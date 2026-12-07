package blob

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awshttp "github.com/aws/aws-sdk-go-v2/aws/transport/http"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

// R2Config locates a Cloudflare R2 bucket (any S3-compatible endpoint works).
type R2Config struct {
	Endpoint        string // e.g. https://<account-id>.r2.cloudflarestorage.com
	Bucket          string
	AccessKeyID     string
	SecretAccessKey string
}

// R2 stores blobs in a Cloudflare R2 bucket through its S3-compatible API.
type R2 struct {
	client *s3.Client
	bucket string
}

// NewR2 builds the client and checks the credentials with one cheap request,
// so a misconfigured bucket fails at startup rather than on the first upload.
func NewR2(ctx context.Context, cfg R2Config) (*R2, error) {
	client := s3.New(s3.Options{
		Region:       "auto",
		BaseEndpoint: aws.String(cfg.Endpoint),
		Credentials:  credentials.NewStaticCredentialsProvider(cfg.AccessKeyID, cfg.SecretAccessKey, ""),
		UsePathStyle: true,
		// R2 rejects some of the SDK's default checksum headers; only send them when required.
		RequestChecksumCalculation: aws.RequestChecksumCalculationWhenRequired,
		ResponseChecksumValidation: aws.ResponseChecksumValidationWhenRequired,
	})
	r := &R2{client: client, bucket: cfg.Bucket}

	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	// A missing key answers 404 when the credentials and bucket are right; 403
	// or a network error means they are not. Works with object-scoped tokens.
	_, err := client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: &r.bucket, Key: aws.String("startup-check/missing")})
	if err != nil && !isNotFound(err) {
		return nil, fmt.Errorf("R2 bucket %q check failed: %w", cfg.Bucket, err)
	}
	return r, nil
}

// Put buffers r to a temporary file first: S3 needs the length up front, and
// a reader that fails part-way (e.g. over the size limit) uploads nothing.
func (s *R2) Put(ctx context.Context, key string, r io.Reader) (int64, error) {
	if err := ValidateKey(key); err != nil {
		return 0, err
	}
	tmp, err := os.CreateTemp("", "reflect-blob-*")
	if err != nil {
		return 0, err
	}
	defer func() {
		_ = tmp.Close()
		_ = os.Remove(tmp.Name())
	}()
	n, err := io.Copy(tmp, r)
	if err != nil {
		return 0, err
	}
	if _, err := tmp.Seek(0, io.SeekStart); err != nil {
		return 0, err
	}
	_, err = s.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket: &s.bucket, Key: &key, Body: tmp, ContentLength: aws.Int64(n),
	})
	if err != nil {
		return 0, fmt.Errorf("R2 put %s: %w", key, err)
	}
	return n, nil
}

func (s *R2) Open(ctx context.Context, key string) (*Object, error) {
	if err := ValidateKey(key); err != nil {
		return nil, err
	}
	out, err := s.client.GetObject(ctx, &s3.GetObjectInput{Bucket: &s.bucket, Key: &key})
	if err != nil {
		if isNotFound(err) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("R2 get %s: %w", key, err)
	}
	obj := &Object{
		ReadSeekCloser: &r2Reader{ctx: ctx, s: s, key: key, size: aws.ToInt64(out.ContentLength), body: out.Body},
		Size:           aws.ToInt64(out.ContentLength),
	}
	if out.LastModified != nil {
		obj.ModTime = *out.LastModified
	}
	return obj, nil
}

func (s *R2) Delete(ctx context.Context, key string) error {
	if err := ValidateKey(key); err != nil {
		return err
	}
	// S3 answers 204 for missing keys too, so this is already idempotent.
	if _, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: &s.bucket, Key: &key}); err != nil {
		return fmt.Errorf("R2 delete %s: %w", key, err)
	}
	return nil
}

// r2Reader makes an object seekable for http.ServeContent: it streams the
// initial GET and, after a Seek, reopens the object with a Range request.
type r2Reader struct {
	ctx  context.Context
	s    *R2
	key  string
	size int64
	off  int64
	body io.ReadCloser // nil after a Seek until the next Read
}

func (r *r2Reader) Read(p []byte) (int, error) {
	if r.off >= r.size {
		return 0, io.EOF
	}
	if r.body == nil {
		out, err := r.s.client.GetObject(r.ctx, &s3.GetObjectInput{
			Bucket: &r.s.bucket, Key: &r.key, Range: aws.String(fmt.Sprintf("bytes=%d-", r.off)),
		})
		if err != nil {
			return 0, fmt.Errorf("R2 range get %s: %w", r.key, err)
		}
		r.body = out.Body
	}
	n, err := r.body.Read(p)
	r.off += int64(n)
	return n, err
}

func (r *r2Reader) Seek(offset int64, whence int) (int64, error) {
	var next int64
	switch whence {
	case io.SeekStart:
		next = offset
	case io.SeekCurrent:
		next = r.off + offset
	case io.SeekEnd:
		next = r.size + offset
	default:
		return 0, errors.New("invalid whence")
	}
	if next < 0 {
		return 0, errors.New("negative position")
	}
	if next != r.off {
		r.closeBody()
		r.off = next
	}
	return next, nil
}

func (r *r2Reader) Close() error {
	r.closeBody()
	return nil
}

func (r *r2Reader) closeBody() {
	if r.body != nil {
		_ = r.body.Close()
		r.body = nil
	}
}

func isNotFound(err error) bool {
	var re *awshttp.ResponseError
	return errors.As(err, &re) && re.HTTPStatusCode() == 404
}

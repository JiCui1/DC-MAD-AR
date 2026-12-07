package mail

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"fmt"
	"math/big"
	"net"
	"strconv"
	"strings"
	"testing"
	"time"
)

// smtpSession is what the fake server saw: the commands and the DATA payload.
type smtpSession struct {
	commands []string
	message  string
}

// fakeSMTPServer accepts one implicit-TLS connection and records the session.
func fakeSMTPServer(t *testing.T, cert tls.Certificate) (net.Listener, <-chan smtpSession, <-chan error) {
	t.Helper()
	listener, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{
		Certificates: []tls.Certificate{cert},
		MinVersion:   tls.VersionTLS12,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { listener.Close() })

	done := make(chan smtpSession, 1)
	serverErr := make(chan error, 1)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			serverErr <- err
			return
		}
		defer conn.Close()
		reader := bufio.NewReader(conn)
		write := func(response string) error {
			_, err := fmt.Fprint(conn, response+"\r\n")
			return err
		}
		if err := write("220 test SMTP"); err != nil {
			serverErr <- err
			return
		}
		var session smtpSession
		var message strings.Builder
		inData := false
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				serverErr <- err
				return
			}
			line = strings.TrimRight(line, "\r\n")
			if inData {
				if line == "." {
					session.message = message.String()
					inData = false
					if err := write("250 queued"); err != nil {
						serverErr <- err
						return
					}
				} else {
					message.WriteString(line + "\n")
				}
				continue
			}
			session.commands = append(session.commands, line)
			var reply string
			switch {
			case strings.HasPrefix(line, "EHLO "):
				reply = "250 test SMTP"
			case strings.HasPrefix(line, "AUTH PLAIN "):
				reply = "235 authenticated"
			case strings.HasPrefix(line, "MAIL FROM:"):
				reply = "250 sender accepted"
			case strings.HasPrefix(line, "RCPT TO:"):
				reply = "250 recipient accepted"
			case line == "DATA":
				inData = true
				reply = "354 send message"
			case line == "QUIT":
				done <- session
				serverErr <- write("221 bye")
				return
			default:
				serverErr <- fmt.Errorf("unexpected SMTP command %q", line)
				return
			}
			if err := write(reply); err != nil {
				serverErr <- err
				return
			}
		}
	}()
	return listener, done, serverErr
}

func mailerFor(t *testing.T, listener net.Listener, roots *x509.CertPool) SMTPMailer {
	t.Helper()
	host, portText, err := net.SplitHostPort(listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	port, err := strconv.Atoi(portText)
	if err != nil {
		t.Fatal(err)
	}
	return SMTPMailer{
		Host: host, Port: port, Username: "api_token", Password: "test-token",
		From:      "Reflect AR <no-reply@example.test>",
		tlsConfig: &tls.Config{ServerName: host, RootCAs: roots, MinVersion: tls.VersionTLS12},
	}
}

func TestSMTPMailerImplicitTLS(t *testing.T) {
	cert, roots := testCertificate(t)
	listener, done, serverErr := fakeSMTPServer(t, cert)
	mailer := mailerFor(t, listener, roots)
	// The test server listens on a random port; take the port-465 (implicit TLS) path.
	mailer.Port = 465
	mailer.dialAddr = listener.Addr().String()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := mailer.Send(ctx, Message{To: "recipient@example.test", Subject: "Test", Body: "magic link"}); err != nil {
		t.Fatal(err)
	}
	if err := <-serverErr; err != nil {
		t.Fatal(err)
	}
	got := <-done

	wantCmds := map[string]bool{
		"MAIL FROM:<no-reply@example.test>": false,
		"RCPT TO:<recipient@example.test>":  false,
	}
	for _, c := range got.commands {
		if _, ok := wantCmds[c]; ok {
			wantCmds[c] = true
		}
	}
	for c, seen := range wantCmds {
		if !seen {
			t.Errorf("missing envelope command %q in %q", c, got.commands)
		}
	}
	for _, want := range []string{
		`From: "Reflect AR" <no-reply@example.test>`,
		"To: <recipient@example.test>",
		"Subject: Test",
		"Message-ID: <",
		"@example.test>",
		"magic link",
	} {
		if !strings.Contains(got.message, want) {
			t.Errorf("message missing %q:\n%s", want, got.message)
		}
	}
}

func TestSMTPMailerTimesOutOnStalledServer(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		time.Sleep(5 * time.Second) // never greets
	}()

	host, portText, _ := net.SplitHostPort(listener.Addr().String())
	port, _ := strconv.Atoi(portText)
	mailer := SMTPMailer{Host: host, Port: port, From: "no-reply@example.test"}
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	start := time.Now()
	if err := mailer.Send(ctx, Message{To: "recipient@example.test", Subject: "Test", Body: "x"}); err == nil {
		t.Fatal("expected an error from a server that never responds")
	}
	if elapsed := time.Since(start); elapsed > 2*time.Second {
		t.Fatalf("Send took %v; the context deadline was not honoured", elapsed)
	}
}

func TestSMTPMailerRejectsBadFrom(t *testing.T) {
	mailer := SMTPMailer{Host: "127.0.0.1", Port: 1, From: "Reflect AR"}
	if err := mailer.Send(context.Background(), Message{To: "recipient@example.test", Subject: "Test"}); err == nil {
		t.Fatal("expected an error for a From without an address")
	}
}

func testCertificate(t *testing.T) (tls.Certificate, *x509.CertPool) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	template := x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: "127.0.0.1"},
		IPAddresses:  []net.IP{net.ParseIP("127.0.0.1")},
		NotBefore:    time.Now().Add(-time.Minute),
		NotAfter:     time.Now().Add(time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature | x509.KeyUsageKeyEncipherment,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, &template, &template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	keyPEM := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})
	certPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	cert, err := tls.X509KeyPair(certPEM, keyPEM)
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AddCert(parsed)
	return cert, roots
}

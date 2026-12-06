//! HTTP to Ward's local control service, the backend every client shares.
//! Plain requests with no credentials and no Origin header: the service
//! accepts changes from local clients and refuses only cross-site browsers.

use std::time::Duration;

use crate::model::Status;

pub const CONTROL_PAGE_URL: &str = "http://127.0.0.1:43173";
pub const STATUS: &str = "/api/status";
pub const TOGGLE: &str = "/api/toggle";
pub const STOP_RESOLVER: &str = "/api/stop-proxy";

#[derive(Debug, PartialEq)]
pub struct Reply {
    /// The service applied the request (2xx).
    pub ok: bool,
    /// The state it reported, also on a refused change.
    pub status: Status,
}

fn agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(timeout))
        .http_status_as_error(false)
        .build()
        .into()
}

/// `GET` the current status. `None` when the service is not answering.
pub fn status(base: &str) -> Option<Reply> {
    read(agent(Duration::from_secs(8)).get(format!("{base}{STATUS}")).call())
}

/// `POST` a change. A change waits for the helper's resolver checks (up to 30 s).
pub fn change(base: &str, path: &str, body: Option<serde_json::Value>) -> Option<Reply> {
    let request = agent(Duration::from_secs(60)).post(format!("{base}{path}"));
    read(match body {
        // A string body has a known length, so it is sent with Content-Length.
        Some(json) => request.header("Content-Type", "application/json").send(json.to_string()),
        None => request.send_empty(),
    })
}

fn read(response: Result<ureq::http::Response<ureq::Body>, ureq::Error>) -> Option<Reply> {
    let mut response = response.ok()?;
    let ok = response.status().is_success();
    let status = serde_json::from_str(&response.body_mut().read_to_string().ok()?).ok()?;
    Some(Reply { ok, status })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::tests::fixture;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::thread;

    /// Serve one canned response and return what the client sent.
    fn serve_once(status_line: &str, body: String) -> (String, thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let status_line = status_line.to_owned();
        let handle = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut request = String::new();
            let mut length = 0;
            loop {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                    length = value.trim().parse().unwrap();
                }
                request.push_str(&line);
                if line == "\r\n" {
                    break;
                }
            }
            let mut content = vec![0; length];
            reader.read_exact(&mut content).unwrap();
            request.push_str(&String::from_utf8(content).unwrap());
            write!(
                stream,
                "HTTP/1.1 {status_line}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
            request
        });
        (base, handle)
    }

    fn json(name: &str) -> String {
        std::fs::read_to_string(format!("{}/../../../packages/api/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"))).unwrap()
    }

    #[test]
    fn reads_the_status() {
        let (base, server) = serve_once("200 OK", json("encrypted"));
        assert_eq!(
            status(&base),
            Some(Reply {
                ok: true,
                status: fixture("encrypted")
            })
        );
        assert!(server.join().unwrap().starts_with("GET /api/status HTTP/1.1"));
    }

    #[test]
    fn sends_a_change_as_json_without_credentials_or_an_origin() {
        let (base, server) = serve_once("200 OK", json("automatic"));
        let reply = change(&base, TOGGLE, Some(serde_json::json!({ "enabled": false }))).unwrap();
        assert!(reply.ok);
        let request = server.join().unwrap().to_ascii_lowercase();
        assert!(request.starts_with("post /api/toggle http/1.1"));
        assert!(request.contains("content-type: application/json"));
        assert!(request.ends_with(r#"{"enabled":false}"#));
        assert!(!request.contains("origin:") && !request.contains("authorization:"));
    }

    #[test]
    fn keeps_the_reported_status_when_a_change_is_refused() {
        let (base, server) = serve_once("500 Internal Server Error", json("offline"));
        let reply = change(&base, STOP_RESOLVER, None).unwrap();
        assert!(!reply.ok);
        assert_eq!(
            reply.status.last_error.as_deref(),
            Some("The local resolver did not answer DNS queries.")
        );
        server.join().unwrap();
    }

    #[test]
    fn treats_a_non_status_reply_or_a_closed_port_as_no_service() {
        let (base, server) = serve_once("403 Forbidden", "Forbidden".into());
        assert_eq!(status(&base), None);
        server.join().unwrap();
        let closed = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        assert_eq!(status(&format!("http://{closed}")), None);
    }
}

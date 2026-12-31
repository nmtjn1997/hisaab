import WebKit
import AppKit
// The app in Safari's own engine, which is part of macOS (no Xcode, private-window storage):
//   swiftc -O tests/ui/safari.swift -o /tmp/hisaab-safari && python3 -m http.server 8977 --bind 127.0.0.1 &
//   /tmp/hisaab-safari http://127.0.0.1:8977/ tests/ui/safari.js [picture.png]
// It walks every page, adds by text, takes a person out and stores a photo. The mic is always refused here.
class D: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  let js: String; let shot: String?; var done = false
  init(_ j: String, _ s: String?) { js = j; shot = s }
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { print("page:", m.body) }
  func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { print("fail", e); exit(1) }
  func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { print("fail", e); exit(1) }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
    if done { return }; done = true
    w.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { r in
      switch r { case .success(let v): print(v); case .failure(let e): print("driver error:", (e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e) }
      guard let s = self.shot else { exit(0) }
      w.takeSnapshot(with: nil) { i, _ in if let t = i?.tiffRepresentation, let b = NSBitmapImageRep(data: t), let p = b.representation(using: .png, properties: [:]) { try? p.write(to: URL(fileURLWithPath: s)) }; exit(0) }
    }
  }
}
let a = CommandLine.arguments, app = NSApplication.shared; app.setActivationPolicy(.prohibited)
let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent()
let d = D(try! String(contentsOfFile: a[2], encoding: .utf8), a.count > 3 ? a[3] : nil)
c.userContentController.add(d, name: "log")
// The window is never shown, and a hidden page gets no frames, which reading a PDF needs.
c.userContentController.addUserScript(WKUserScript(source: "window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16); window.cancelAnimationFrame = clearTimeout;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
c.userContentController.addUserScript(WKUserScript(source: "for (const k of ['error','unhandledrejection']) addEventListener(k, (e) => webkit.messageHandlers.log.postMessage(k + ' ' + (e.message || e.reason) + ' ' + (e.filename || '').split('/').pop() + ':' + (e.lineno || '')));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
let w = WKWebView(frame: NSRect(x: 0, y: 0, width: 390, height: 844), configuration: c); w.navigationDelegate = d
let win = NSWindow(contentRect: w.frame, styleMask: .borderless, backing: .buffered, defer: false); win.contentView = w
w.load(URLRequest(url: URL(string: a[1])!))
DispatchQueue.main.asyncAfter(deadline: .now() + 60) { print("timeout"); exit(2) }
app.run()

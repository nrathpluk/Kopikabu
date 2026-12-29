// แอป Mac ของ Kopikabu: หน้าต่างเดียวที่เปิดเว็บจริง ข้อมูลเก็บในแอปและซิงก์ด้วยลิงก์ส่วนตัวเหมือนเบราว์เซอร์
// สร้างและติดตั้งด้วย mac/build.sh
import Cocoa
import ImageIO
import ServiceManagement
import Vision
import WebKit

let home = URL(string: "https://stock-cost-book.vercel.app/")!

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuItemValidation, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    var tint: NSKeyValueObservation?
    var retry: Timer?
    let cover = NSTextField(labelWithString: "กำลังเปิด Kopikabu")

    func applicationDidFinishLaunching(_ n: Notification) {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .default()
        c.limitsNavigationsToAppBoundDomains = true // ทำให้ service worker ทำงาน จึงเปิดได้ตอนไม่มีเน็ต
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "slip")
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isHidden = true

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 840),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Kopikabu"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.minSize = NSSize(width: 380, height: 560)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("main")
        window.backgroundColor = NSColor(name: nil) {
            $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
                ? NSColor(srgbRed: 0x10 / 255, green: 0x17 / 255, blue: 0x14 / 255, alpha: 1)
                : NSColor(srgbRed: 0xDD / 255, green: 0xE7 / 255, blue: 0xE1 / 255, alpha: 1)
        }
        let box = NSView()
        window.contentView = box
        for v in [cover, web!] as [NSView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            box.addSubview(v)
        }
        cover.font = .systemFont(ofSize: 15)
        cover.textColor = .secondaryLabelColor
        cover.alignment = .center
        cover.maximumNumberOfLines = 0
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: box.topAnchor), web.bottomAnchor.constraint(equalTo: box.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: box.leadingAnchor), web.trailingAnchor.constraint(equalTo: box.trailingAnchor),
            cover.centerXAnchor.constraint(equalTo: box.centerXAnchor), cover.centerYAnchor.constraint(equalTo: box.centerYAnchor),
        ])
        // แถบหัวหน้าต่างใช้สีเดียวกับหน้าเว็บ รวมถึงตอนสลับโหมดมืดในแอป
        tint = web.observe(\.themeColor) { [weak self] w, _ in
            if let color = w.themeColor { self?.window.backgroundColor = color }
        }
        menu()
        load()
        warm()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()

        #if !CHECK
        // เปิดเองตอนเปิดเครื่อง ตั้งให้ครั้งแรกครั้งเดียว ถ้าปิดไว้ภายหลังจะไม่เปิดกลับเอง
        if !UserDefaults.standard.bool(forKey: "loginAsked") {
            do { try SMAppService.mainApp.register(); UserDefaults.standard.set(true, forKey: "loginAsked") }
            catch { NSLog("login item: %@", error.localizedDescription) }
        }
        #endif
    }

    // MARK: เปิดหน้าเว็บ ถ้าเน็ตยังไม่มา (เช่นเพิ่งเปิดเครื่อง) ลองใหม่เอง
    func load() {
        retry?.invalidate()
        web.load(URLRequest(url: home, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 20))
    }
    func failed(_ e: Error) {
        let code = (e as NSError).code
        if code == NSURLErrorCancelled || code == 102 { return }
        cover.stringValue = "ยังต่ออินเทอร์เน็ตไม่ได้\nจะลองใหม่ให้เอง"
        web.isHidden = true
        retry?.invalidate()
        retry = Timer.scheduledTimer(withTimeInterval: 4, repeats: false) { [weak self] _ in self?.load() }
    }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { failed(e) }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { failed(e) }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        web.isHidden = false
        window.makeFirstResponder(web)
        #if CHECK
        check()
        #endif
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() }

    // MARK: ลิงก์ออกนอกเว็บเปิดในเบราว์เซอร์ และไฟล์สำรองลงโฟลเดอร์ดาวน์โหลด
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if a.shouldPerformDownload { done(.download); return }
        if let u = a.request.url, a.targetFrame?.isMainFrame ?? true, u.host != home.host, u.scheme == "https" {
            NSWorkspace.shared.open(u); done(.cancel); return
        }
        done(.allow)
    }
    func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String, completionHandler done: @escaping @MainActor (URL?) -> Void) {
        let p = NSSavePanel()
        p.nameFieldStringValue = name
        p.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        p.beginSheetModal(for: window) { ok in
            guard ok == .OK, let u = p.url else { done(nil); return }
            try? FileManager.default.removeItem(at: u) // ผู้ใช้ยืนยันการแทนที่ในหน้าต่างบันทึกแล้ว
            done(u)
        }
    }
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping @MainActor ([URL]?) -> Void) {
        let o = NSOpenPanel()
        o.allowsMultipleSelection = p.allowsMultipleSelection
        o.beginSheetModal(for: window) { done($0 == .OK ? o.urls : nil) }
    }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt t: String, defaultText d: String?, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping @MainActor (String?) -> Void) {
        let a = NSAlert(), i = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        a.messageText = t; i.stringValue = d ?? ""; a.accessoryView = i
        a.addButton(withTitle: "ตกลง"); a.addButton(withTitle: "ยกเลิก")
        a.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn ? i.stringValue : nil) }
    }

    // MARK: อ่านข้อความในรูปสลิปด้วยตัวอ่านของ macOS ในเครื่อง รูปไม่ถูกบันทึกหรือส่งออก
    // คืน lines = [[ข้อความ, x, y, กว้าง, สูง]] จากตัวอ่านไทย+อังกฤษ และ alt = ข้อความจากตัวอ่านอังกฤษล้วน ใช้เทียบตัวเลข
    static func read(_ image: CGImage, _ langs: [String]) throws -> [[Any]] {
        let r = VNRecognizeTextRequest()
        r.recognitionLevel = .accurate
        r.recognitionLanguages = langs
        r.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: image).perform([r])
        return (r.results ?? []).compactMap { o in
            guard let t = o.topCandidates(1).first else { return nil }
            let b = o.boundingBox
            return [t.string, b.minX, 1 - b.maxY, b.width, b.height]
        }
    }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping @MainActor (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == home.host, let s = m.body as? String, s.count < 60_000_000, let d = Data(base64Encoded: s) else { reply(nil, "bad_input"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            var out: [String: Any]?
            if let src = CGImageSourceCreateWithData(d as CFData, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil),
               let a = try? App.read(img, ["th-TH", "en-US"]), let b = try? App.read(img, ["en-US"]) {
                out = ["lines": a, "alt": b.map { $0[0] }]
            }
            DispatchQueue.main.async { reply(out, out == nil ? "unreadable" : nil) }
        }
    }
    // ครั้งแรกของเครื่อง macOS ใช้เวลาเตรียมตัวอ่านราวครึ่งนาที จึงเตรียมไว้ก่อนหลังเปิดแอป
    func warm() {
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 6) {
            guard let c = CGContext(data: nil, width: 320, height: 120, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return }
            c.setFillColor(.white); c.fill(CGRect(x: 0, y: 0, width: 320, height: 120))
            NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
            NSAttributedString(string: "ซื้อ 1.23 USD", attributes: [.font: NSFont.systemFont(ofSize: 36), .foregroundColor: NSColor.black]).draw(at: NSPoint(x: 16, y: 36))
            guard let i = c.makeImage() else { return }
            _ = try? App.read(i, ["th-TH", "en-US"]); _ = try? App.read(i, ["en-US"])
        }
    }

    // MARK: ปิดหน้าต่างแล้วแอปยังอยู่ใน Dock กดไอคอนเพื่อเปิดกลับ
    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows v: Bool) -> Bool { window.makeKeyAndOrderFront(nil); return true }

    @objc func reload() { if web.url == nil { load() } else { web.reload() } }
    @objc func login(_ s: NSMenuItem) {
        do { if SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() } else { try SMAppService.mainApp.register() } }
        catch { SMAppService.openSystemSettingsLoginItems() }
    }
    func validateMenuItem(_ i: NSMenuItem) -> Bool {
        if i.action == #selector(login) { i.state = SMAppService.mainApp.status == .enabled ? .on : .off }
        return true
    }

    func menu() {
        let bar = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) { let m = NSMenu(title: title); items.forEach(m.addItem); let i = NSMenuItem(); i.submenu = m; bar.addItem(i) }
        func item(_ t: String, _ s: Selector?, _ k: String, _ f: NSEvent.ModifierFlags = .command) -> NSMenuItem { let i = NSMenuItem(title: t, action: s, keyEquivalent: k); i.keyEquivalentModifierMask = f; return i }
        add("Kopikabu", [
            item("เปิดเองตอนเปิดเครื่อง", #selector(login), ""), .separator(),
            item("ซ่อน Kopikabu", #selector(NSApplication.hide(_:)), "h"), .separator(),
            item("ออกจาก Kopikabu", #selector(NSApplication.terminate(_:)), "q"),
        ])
        add("แก้ไข", [
            item("เลิกทำ", Selector(("undo:")), "z"), item("ทำซ้ำ", Selector(("redo:")), "z", [.command, .shift]), .separator(),
            item("ตัด", #selector(NSText.cut(_:)), "x"), item("คัดลอก", #selector(NSText.copy(_:)), "c"),
            item("วาง", #selector(NSText.paste(_:)), "v"), item("เลือกทั้งหมด", #selector(NSText.selectAll(_:)), "a"),
        ])
        add("หน้าต่าง", [
            item("โหลดใหม่", #selector(reload), "r"), .separator(),
            item("ย่อ", #selector(NSWindow.performMiniaturize(_:)), "m"), item("ปิดหน้าต่าง", #selector(NSWindow.performClose(_:)), "w"),
        ])
        NSApp.mainMenu = bar
    }

    #if CHECK
    // ใช้ตอนทดสอบเท่านั้น ไม่อยู่ในแอปที่ติดตั้ง
    func check() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) {
            self.web.callAsyncJavaScript("""
              const sw = await Promise.race([navigator.serviceWorker ? navigator.serviceWorker.ready.then(r => r.active.state) : 'none', new Promise(r => setTimeout(() => r('timeout'), 5000))]);
              const t = localStorage.t || 'first'; localStorage.t = 'kept';
              const q = await fetch('/api/quote?symbols=NVDA').then(r => r.json()).then(j => j.quotes.NVDA.price, String);
              return JSON.stringify({title: document.title, sw, storage: t, quote: q, clip: !!navigator.clipboard, font: document.fonts.check('500 20px Mitr'), over: document.documentElement.scrollWidth - innerWidth, text: document.querySelector('main').innerText.slice(0, 60)});
            """, in: nil, in: .page) { r in
                print(r)
                self.web.takeSnapshot(with: nil) { img, _ in
                    if let t = img?.tiffRepresentation, let b = NSBitmapImageRep(data: t) {
                        try? b.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: ProcessInfo.processInfo.environment["SHOT"] ?? "/dev/null"))
                    }
                    exit(0)
                }
            }
        }
    }
    #endif
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()

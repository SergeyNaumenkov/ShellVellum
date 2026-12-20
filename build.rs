fn main() {
    println!("cargo:rerun-if-changed=assets/termnote.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        winresource::WindowsResource::new()
            .set("ProductName", "Termnote")
            .set("FileDescription", env!("CARGO_PKG_DESCRIPTION"))
            .set("OriginalFilename", "termnote.exe")
            .set("LegalCopyright", "Copyright (c) 2026 Sergey Naumenkov")
            .set_icon("assets/termnote.ico")
            .compile()
            .expect("Failed to embed the Termnote icon");
    }
}

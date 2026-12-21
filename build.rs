fn main() {
    println!("cargo:rerun-if-changed=assets/shellvellum.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        winresource::WindowsResource::new()
            .set("ProductName", "ShellVellum")
            .set("FileDescription", env!("CARGO_PKG_DESCRIPTION"))
            .set("OriginalFilename", "shellvellum.exe")
            .set("LegalCopyright", "Copyright (c) 2026 Sergey Naumenkov")
            .set_icon("assets/shellvellum.ico")
            .compile()
            .expect("Failed to embed the ShellVellum icon");
    }
}

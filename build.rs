fn main() {
    println!("cargo:rerun-if-changed=assets/termnote.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        winresource::WindowsResource::new()
            .set_icon("assets/termnote.ico")
            .compile()
            .expect("Failed to embed the Termnote icon");
    }
}

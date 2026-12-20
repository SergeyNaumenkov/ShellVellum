mod locale;
mod project;
mod runner;
mod window;

use project::Project;
use serde_json::json;
use std::{io, path::Path};
use winit::{
    application::ApplicationHandler,
    event::WindowEvent,
    event_loop::{ActiveEventLoop, EventLoop, EventLoopProxy},
    window::{Window, WindowId},
};
use wry::WebView;
enum Event {
    Ui(String),
    Shell(u64, String, String),
}

struct App {
    resize: Option<window::Resize>,
    runner: Option<runner::Runner>,
    generation: u64,
    webview: Option<WebView>,
    window: Option<Window>,
    proxy: EventLoopProxy<Event>,
    project: Project,
}
impl App {
    fn reset_shell(&mut self) {
        // Ignore late output from a stopped session so it never reaches the next project.
        self.generation += 1;
        self.runner = None;
    }

    fn run(&mut self, code: &str) -> io::Result<()> {
        if self.runner.is_none() {
            let proxy = self.proxy.clone();
            let id = self.generation;
            let dir = self.project.file.as_deref().and_then(Path::parent);
            self.runner = Some(runner::Runner::start(dir, move |event, text| {
                let _ = proxy.send_event(Event::Shell(id, event.into(), text.into()));
            })?);
        }
        self.runner.as_ref().unwrap().run(code.into())
    }

    fn send(&self, event: &str, value: serde_json::Value) {
        if let Some(view) = &self.webview {
            let _ = view.evaluate_script(&format!("window.receive({}, {})", json!(event), value));
        }
    }
    fn file_command(&mut self, command: &str, data: &str) -> io::Result<()> {
        let Some(window) = &self.window else {
            return Ok(());
        };
        if command == "open" {
            match self.project.open(window)? {
                Some(project) => self.send("opened", json!(project)),
                None => self.send("cancel", json!(null)),
            }
        } else {
            match self.project.save(window, data, command == "saveAs")? {
                Some(name) => self.send("saved", json!(name)),
                None => self.send("cancel", json!(null)),
            }
        }
        Ok(())
    }
}

impl ApplicationHandler<Event> for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        // Keep the current project and WebView when winit calls resumed again.
        if self.window.is_some() {
            return;
        }
        let window = window::create(event_loop);
        self.webview = Some(window::create_view(&window, self.proxy.clone()));
        self.window = Some(window);
    }
    fn user_event(&mut self, event_loop: &ActiveEventLoop, event: Event) {
        let message = match event {
            Event::Ui(message) => message,
            Event::Shell(id, event, text) => {
                if id == self.generation {
                    if event == "done" && text == "closed" {
                        self.reset_shell();
                    }
                    self.send(&event, json!(text));
                }
                return;
            }
        };
        let Some(w) = &self.window else { return };
        let (command, data) = message.split_once('\n').unwrap_or((&message, ""));
        match command {
            "language" => {
                if let Err(error) = locale::set(data) {
                    self.send("languageError", json!(error.to_string()));
                }
            }
            "drag" => {
                let _ = w.drag_window();
            }
            "minimize" => w.set_minimized(true),
            "maximize" => w.set_maximized(!w.is_maximized()),
            "exit" => event_loop.exit(),
            "run" => {
                if let Err(err) = self.run(data) {
                    self.reset_shell();
                    self.send("output", json!(err.to_string()));
                    self.send("done", json!("closed"));
                }
            }
            "stop" => self.reset_shell(),
            "new" => {
                self.reset_shell();
                self.project = Project::default();
            }
            "accept" => {
                if self.project.accept() {
                    self.reset_shell();
                }
            }
            "open" | "save" | "saveAs" => {
                if let Err(err) = self.file_command(command, data) {
                    self.send("error", json!(err.to_string()))
                }
            }
            "resize-start" => self.resize = window::Resize::start(w, data),
            "resize" => {
                if let Some(resize) = &self.resize {
                    resize.apply(w, data)
                }
            }
            "resize-end" => self.resize = None,
            _ => {}
        }
    }
    fn window_event(&mut self, _: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        match event {
            WindowEvent::CloseRequested => self.send("close", json!(null)),
            WindowEvent::Resized(_) => self.send(
                "maximized",
                json!(self.window.as_ref().unwrap().is_maximized()),
            ),
            _ => {}
        }
    }
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let event_loop = EventLoop::<Event>::with_user_event().build()?;
    let mut app = App {
        resize: None,
        runner: None,
        generation: 0,
        proxy: event_loop.create_proxy(),
        window: None,
        webview: None,
        project: Project::default(),
    };
    event_loop.run_app(&mut app)?;
    Ok(())
}

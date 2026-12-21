#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod locale;
mod project;
mod runner;
mod settings;
mod storage;
mod themes;
mod window;

use project::Project;
use serde_json::json;
use std::{
    io,
    path::{Path, PathBuf},
};
use winit::{
    application::ApplicationHandler,
    event::WindowEvent,
    event_loop::{ActiveEventLoop, EventLoop, EventLoopProxy},
    window::{Window, WindowId},
};
use wry::WebView;
enum Event {
    PageLoaded,
    Ui(String),
    Shell(u64, String, String),
}

struct App {
    startup_error: Option<io::Error>,
    startup_path: Option<PathBuf>,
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
        let runner = match &self.runner {
            Some(runner) => runner,
            None => {
                let proxy = self.proxy.clone();
                let id = self.generation;
                let dir = self.project.file.as_deref().and_then(Path::parent);
                self.runner
                    .insert(runner::Runner::start(dir, move |event, text| {
                        let _ = proxy.send_event(Event::Shell(id, event.into(), text.into()));
                    })?)
            }
        };
        runner.run(serde_json::from_str(code)?)
    }

    fn send(&self, event: &str, value: serde_json::Value) {
        if let Some(view) = &self.webview {
            let _ = view.evaluate_script(&format!("window.receive({}, {})", json!(event), value));
        }
    }
    fn update_window_title(&self) {
        if let Some(window) = &self.window {
            match self.project.file.as_deref().and_then(Path::file_name) {
                Some(name) => {
                    window.set_title(&format!("{} — ShellVellum", name.to_string_lossy()))
                }
                None => window.set_title("ShellVellum"),
            }
        }
    }

    fn file_command(&mut self, command: &str, data: &str) -> io::Result<()> {
        let Some(window) = &self.window else {
            return Ok(());
        };

        /*
           Open project from file
               Or save project to file
        */
        if command == "open" {
            match self.project.open(window)? {
                Some(project) => self.send("opened", json!(project)),
                None => self.send("cancel", json!(null)),
            }
        } else {
            match self.project.save(window, data, command == "saveAs")? {
                Some(name) => {
                    self.update_window_title();
                    self.send("saved", json!(name));
                }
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
        match window::create(event_loop, self.proxy.clone()) {
            Ok((window, view)) => {
                self.webview = Some(view);
                self.window = Some(window);
            }
            Err(error) => {
                // resumed cannot return a Result. Propagate the failure after run_app exits.
                self.startup_error = Some(error);
                event_loop.exit();
            }
        }
    }
    fn user_event(&mut self, event_loop: &ActiveEventLoop, event: Event) {
        let message = match event {
            Event::PageLoaded => {
                // Consume the startup file once, after WebView2 has loaded the document.
                // The editor validates it before "accept" changes the active project.
                if let Some(path) = self.startup_path.take() {
                    match self.project.open_path(&path) {
                        Ok(project) => self.send("opened", json!(project)),
                        Err(error) => {
                            self.send("error", json!(format!("{}\n{error}", path.display())))
                        }
                    }
                }
                return;
            }
            Event::Ui(message) => message,
            Event::Shell(id, event, text) => {
                if id == self.generation {
                    if event == "sessionLost" || (event == "done" && text == "closed") {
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
            "settings" => match settings::save_changes(data) {
                Ok(language) => {
                    locale::apply(language);
                    self.send("settingsSaved", json!(language));
                }
                Err(error) => self.send("settingsError", json!(error.to_string())),
            },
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
            "variables" => {
                if let Some(runner) = &self.runner {
                    if runner.variables(data).is_err() {
                        self.send("variableError", json!(null));
                    }
                } else {
                    self.send("variables", json!("[]"));
                }
            }
            "stop" => self.reset_shell(),
            "new" => {
                self.reset_shell();
                self.project = Project::default();
                self.update_window_title();
            }
            "accept" => {
                if self.project.accept() {
                    self.update_window_title();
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
            WindowEvent::Resized(_) => {
                if let Some(window) = &self.window {
                    self.send("maximized", json!(window.is_maximized()));
                }
            }
            _ => {}
        }
    }
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    locale::initialize();
    let event_loop = EventLoop::<Event>::with_user_event().build()?;
    let mut app = App {
        startup_error: None,
        startup_path: std::env::args_os().nth(1).map(PathBuf::from),
        resize: None,
        runner: None,
        generation: 0,
        proxy: event_loop.create_proxy(),
        window: None,
        webview: None,
        project: Project::default(),
    };
    event_loop.run_app(&mut app)?;
    if let Some(error) = app.startup_error {
        // Release builds have no console and the WebView is unavailable.
        rfd::MessageDialog::new()
            .set_level(rfd::MessageLevel::Error)
            .set_title("ShellVellum")
            .set_description(error.to_string())
            .show();
        return Err(error.into());
    }
    Ok(())
}

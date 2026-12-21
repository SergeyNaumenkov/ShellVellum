use crate::Event;
use std::{cell::Cell, io};
use winit::{
    dpi::{LogicalSize, PhysicalPosition, PhysicalSize},
    event_loop::{ActiveEventLoop, EventLoopProxy},
    platform::windows::{IconExtWindows, WindowAttributesExtWindows},
    window::{Icon, Window},
};
use wry::{PageLoadEvent, WebView, WebViewBuilder, WebViewBuilderExtWindows};

const DEFAULT_SIZE: LogicalSize<u32> = LogicalSize::new(1100, 760);
const MIN_SIZE: LogicalSize<u32> = LogicalSize::new(500, 350);

/// The UI draws the title bar and resize handles. Windows resizes the window.
pub fn create(
    event_loop: &ActiveEventLoop,
    proxy: EventLoopProxy<Event>,
) -> io::Result<(Window, WebView)> {
    // The first icon group is also used by Windows Explorer.
    let icon = Icon::from_resource(1, None).ok();
    let attributes = Window::default_attributes()
        .with_taskbar_icon(icon.clone())
        .with_window_icon(icon)
        .with_title("ShellVellum")
        .with_decorations(false)
        .with_resizable(true)
        .with_min_inner_size(MIN_SIZE)
        .with_inner_size(DEFAULT_SIZE);

    let window = event_loop.create_window(attributes).map_err(|error| {
        io::Error::other(format!("{}: {error}", crate::locale::text("windowFailed")))
    })?;
    let view = create_view(&window, proxy).map_err(|error| {
        io::Error::other(format!("{}: {error}", crate::locale::text("viewFailed")))
    })?;
    Ok((window, view))
}

// WebView Embed the entire document so the WebView needs no files at runtime.
// Load shared controls and the editor before registering event handlers.
fn document() -> String {
    let scripts = [
        // Bundle CodeMirror 5.65.20 (MIT) locally to support offline use.
        include_str!("../ui/vendor/codemirror/lib/codemirror.js"),
        include_str!("../ui/vendor/codemirror/mode/powershell/powershell.js"),
        include_str!("../ui/vendor/codemirror/addon/edit/closebrackets.js"),
        include_str!("../ui/vendor/codemirror/mode/python/python.js"),
        include_str!("../ui/vendor/codemirror/mode/javascript/javascript.js"),
        include_str!("../ui/vendor/codemirror/mode/shell/shell.js"),
        include_str!("../ui/vendor/codemirror/mode/sql/sql.js"),
        include_str!("../ui/common.js"),
        include_str!("../ui/i18n.js"),
        include_str!("../ui/theme.js"),
        include_str!("../ui/settings.js"),
        include_str!("../ui/editor.js"),
        include_str!("../ui/snippets.js"),
        include_str!("../ui/conditions.js"),
        include_str!("../ui/cells.js"),
        include_str!("../ui/forms.js"),
        include_str!("../ui/actions.js"),
        include_str!("../ui/outline.js"),
        include_str!("../ui/results.js"),
        include_str!("../ui/variables.js"),
        include_str!("../ui/project.js"),
        include_str!("../ui/execution.js"),
        include_str!("../ui/window.js"),
        include_str!("../ui/events.js"),
    ]
    .join("\n;\n");
    let styles = concat!(
        include_str!("../ui/vendor/codemirror/lib/codemirror.css"),
        include_str!("../ui/styles.css"),
        include_str!("../ui/editor.css"),
        include_str!("../ui/outline.css"),
        include_str!("../ui/results.css"),
        include_str!("../ui/variables.css"),
        include_str!("../ui/settings.css"),
        include_str!("../ui/forms.css"),
        include_str!("../ui/actions.css"),
        include_str!("../ui/conditions.css"),
    );
    include_str!("../ui/index.html")
        .replace(
            "/* licenses */",
            concat!(
                include_str!("../LICENSE"),
                "\nCodeMirror\n",
                include_str!("../ui/vendor/codemirror/LICENSE")
            ),
        )
        .replace(
            "lang=\"en\" data-app",
            &format!("lang=\"{}\" data-app", crate::locale::current()),
        )
        .replace("<!-- logo -->", include_str!("../assets/logo.svg"))
        .replace("/* messages */", crate::locale::MESSAGES)
        .replace("/* styles */", styles)
        .replace("/* scripts */", &scripts)
        .replace("/* schema */", crate::settings::SCHEMA)
        .replace("/* preferences */", &crate::settings::initial_values())
        .replace("/* themes */", &crate::themes::json())
}

fn create_view(window: &Window, proxy: EventLoopProxy<Event>) -> wry::Result<WebView> {
    // WebView2 assigns the embedded HTML a generated URL. Allow only the initial
    // navigation to keep external pages from accessing PowerShell through IPC.
    let initial_load = Cell::new(true);
    let load_proxy = proxy.clone();
    let builder = WebViewBuilder::new()
        .with_on_page_load_handler(move |event, _| {
            if matches!(event, PageLoadEvent::Finished) {
                let _ = load_proxy.send_event(Event::PageLoaded);
            }
        })
        .with_devtools(false)
        .with_default_context_menus(false)
        .with_html(document())
        .with_navigation_handler(move |_| initial_load.replace(false));

    // Route messages through the winit event loop, which owns the window and project state.
    let builder = builder.with_ipc_handler(move |request| {
        let _ = proxy.send_event(Event::Ui(request.into_body()));
    });
    builder.build(window)
}

/// Capture the initial bounds on pointer down. Windows may still be applying
/// the previous resize when the next WebView event arrives.
pub struct Resize {
    side: String,
    origin: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    minimum: PhysicalSize<u32>,
}

impl Resize {
    pub fn start(window: &Window, side: &str) -> Option<Self> {
        if window.is_maximized() {
            return None;
        }
        Some(Self {
            side: side.into(),
            origin: window.outer_position().ok()?,
            size: window.inner_size(),
            minimum: MIN_SIZE.to_physical(window.scale_factor()),
        })
    }

    fn bounds(&self, dx: i32, dy: i32) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
        let mut origin = self.origin;
        let mut size = self.size;
        // After clamping to the minimum size, shift the origin by the actual
        // change in width or height to keep the opposite edge fixed.
        if self.side.contains('w') {
            size.width = size
                .width
                .saturating_add_signed(-dx)
                .max(self.minimum.width);
            origin.x += self.size.width as i32 - size.width as i32;
        } else if self.side.contains('e') {
            size.width = size.width.saturating_add_signed(dx).max(self.minimum.width);
        }
        if self.side.contains('n') {
            size.height = size
                .height
                .saturating_add_signed(-dy)
                .max(self.minimum.height);
            origin.y += self.size.height as i32 - size.height as i32;
        } else if self.side.contains('s') {
            size.height = size
                .height
                .saturating_add_signed(dy)
                .max(self.minimum.height);
        }
        (origin, size)
    }

    pub fn apply(&self, window: &Window, delta: &str) {
        let Some((x, y)) = delta.split_once(',') else {
            return;
        };
        let (Ok(dx), Ok(dy)) = (x.parse(), y.parse()) else {
            return;
        };
        let (origin, size) = self.bounds(dx, dy);
        if origin != window.outer_position().unwrap_or(origin) {
            window.set_outer_position(origin);
        }
        let _ = window.request_inner_size(size);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn corner_keeps_opposite_edges_fixed_at_minimum_size() {
        let drag = Resize {
            side: "nw".into(),
            origin: PhysicalPosition::new(-100, 50),
            size: PhysicalSize::new(900, 600),
            minimum: PhysicalSize::new(500, 350),
        };
        let (origin, size) = drag.bounds(800, 700);
        assert_eq!(size, drag.minimum);
        assert_eq!(origin, PhysicalPosition::new(300, 300));
        assert_eq!(drag.bounds(0, 0), (drag.origin, drag.size));
    }
}

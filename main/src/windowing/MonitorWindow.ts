import path from "path";
import fs from "fs";
import { app, BrowserWindow, Menu, screen, shell } from "electron";
import type { Rectangle } from "electron";
import type { GameWindow } from "./GameWindow";

/**
 * Normal (non-overlay) window used when `windowMode` is "monitor".
 * It lives on a monitor other than the game's and is revealed on price check
 * without stealing focus from the game.
 */
export class MonitorWindow {
  readonly window: BrowserWindow;
  private isQuitting = false;
  private isPlaced = false;
  private saveTimer: NodeJS.Timeout | undefined;
  private statePath = path.join(
    app.getPath("userData"),
    "apt-data",
    "monitor-window.json",
  );

  constructor(
    private poeWindow: GameWindow,
    private refocusGame: () => void,
  ) {
    this.window = new BrowserWindow({
      icon: path.join(__dirname, process.env.STATIC!, "icon.png"),
      title: "Exiled Exchange 2 Plus",
      width: 1400,
      height: 900,
      minWidth: 960,
      minHeight: 600,
      show: false,
      backgroundColor: "#1f2937",
      autoHideMenuBar: true,
      webPreferences: {
        allowRunningInsecureContent: false,
        spellcheck: false,
      },
    });

    this.window.setMenu(
      Menu.buildFromTemplate([
        { role: "editMenu" },
        { role: "reload" },
        { role: "toggleDevTools" },
      ]),
    );

    this.window.webContents.setWindowOpenHandler((details) => {
      shell.openExternal(details.url);
      return { action: "deny" };
    });

    // Closing the window only hides it, the app keeps running in the tray.
    app.on("before-quit", () => {
      this.isQuitting = true;
    });
    this.window.on("close", (e) => {
      if (!this.isQuitting) {
        e.preventDefault();
        this.window.hide();
      }
    });

    this.window.on("moved", this.queueSaveBounds);
    this.window.on("resized", this.queueSaveBounds);
    this.window.on("maximize", this.queueSaveBounds);
    this.window.on("unmaximize", this.queueSaveBounds);
  }

  loadURL(url: string) {
    this.window.loadURL(url);
    this.window.once("ready-to-show", () => {
      this.reveal({ focus: false });
    });
  }

  /**
   * Shows the window on its monitor, restoring it if minimized.
   * With `focus: false` the game keeps keyboard focus.
   */
  reveal(opts: { focus: boolean }) {
    if (!this.isPlaced) {
      this.placeWindow();
      this.isPlaced = true;
    }

    if (opts.focus) {
      if (this.window.isMinimized()) this.window.restore();
      this.window.show();
      this.window.focus();
      return;
    }

    if (this.window.isMinimized() || !this.window.isVisible()) {
      this.window.showInactive();
    }
    if (this.window.isMinimized()) {
      // Some setups ignore SW_SHOWNOACTIVATE on minimized windows,
      // restore() activates the window, so give focus back to the game.
      this.window.restore();
      this.refocusGame();
    }
    this.window.moveTop();
  }

  get isFocused() {
    return this.window.isFocused();
  }

  private placeWindow() {
    const saved = this.readSavedBounds();
    if (saved && this.isOnSomeDisplay(saved)) {
      this.window.setBounds(saved);
      console.log("[MonitorWindow] restored saved bounds", saved);
      return;
    }

    const display = this.pickSecondDisplay();
    this.window.setBounds(display.workArea);
    console.log(
      `[MonitorWindow] ${screen.getAllDisplays().length} display(s), placed on display ${display.id}`,
      display.workArea,
    );
  }

  private pickSecondDisplay(): Electron.Display {
    const displays = screen.getAllDisplays();
    const primary = screen.getPrimaryDisplay();

    let gameDisplay = primary;
    const game = this.poeWindow.bounds;
    if (game && game.width > 0 && game.height > 0) {
      const physical = {
        x: game.x + game.width / 2,
        y: game.y + game.height / 2,
      };
      const center =
        process.platform === "darwin"
          ? physical
          : screen.screenToDipPoint(physical);
      gameDisplay = screen.getDisplayNearestPoint(center);
    }

    return displays.find((d) => d.id !== gameDisplay.id) ?? gameDisplay;
  }

  private isOnSomeDisplay(bounds: Rectangle) {
    return screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      const overlapX =
        Math.min(a.x + a.width, bounds.x + bounds.width) -
        Math.max(a.x, bounds.x);
      const overlapY =
        Math.min(a.y + a.height, bounds.y + bounds.height) -
        Math.max(a.y, bounds.y);
      return overlapX > 100 && overlapY > 100;
    });
  }

  private readSavedBounds(): Rectangle | undefined {
    try {
      const state = JSON.parse(fs.readFileSync(this.statePath, "utf8")) as {
        bounds?: Rectangle;
      };
      const b = state.bounds;
      if (
        b &&
        [b.x, b.y, b.width, b.height].every((n) => Number.isFinite(n)) &&
        b.width >= 400 &&
        b.height >= 300
      ) {
        return b;
      }
    } catch {}
    return undefined;
  }

  private queueSaveBounds = () => {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      if (this.window.isDestroyed() || this.window.isMinimized()) return;
      try {
        fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
        fs.writeFileSync(
          this.statePath,
          JSON.stringify({ bounds: this.window.getBounds() }),
        );
      } catch {}
    }, 500);
  };
}

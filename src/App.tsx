import { useEffect } from "react";
import { Dialogs } from "./dialogs/Dialogs";
import { MainArea } from "./main-area/MainArea";
import { Sidebar } from "./sidebar/Sidebar";
import { connect } from "./store/store";
import { ToolBar } from "./tool-bar/ToolBar";
import { ToolPanel } from "./tool-bar/ToolPanel";
import { useShortcuts } from "./useShortcuts";
import { useTitlebarOverlay } from "./useTitlebarOverlay";

export function App() {
  useShortcuts();
  const overlay = useTitlebarOverlay();
  useEffect(() => {
    const connection = connect();
    return () => {
      void connection.then((disconnect) => disconnect());
    };
  }, []);

  return (
    <div className="flex h-full">
      <Sidebar titlebarInset={overlay} />
      <MainArea />
      <ToolPanel />
      <ToolBar />
      <Dialogs />
    </div>
  );
}

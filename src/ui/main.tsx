import { type App as Host, useApp } from "@modelcontextprotocol/ext-apps/react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ScreenData } from "../tools.ts";
import { Homes } from "./homes.tsx";
import { Picker } from "./picker.tsx";

function Screen() {
  const [data, setData] = useState<ScreenData>();
  const [mode, setMode] = useState("inline");
  const { app, error } = useApp({
    appInfo: { name: "dream-house", version: "0.1.0" },
    capabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    onAppCreated: (app) => {
      app.ontoolresult = (result) => setData(result.structuredContent as ScreenData | undefined);
      app.onhostcontextchanged = () => readContext(app);
    },
  });

  function readContext(app: Host) {
    const context = app.getHostContext();
    document.documentElement.style.colorScheme = context?.theme ?? "light dark";
    setMode(context?.displayMode ?? "inline");
  }
  useEffect(() => { if (app) readContext(app); }, [app]);

  if (error) return <p role="alert">Could not open: {error.message}</p>;
  if (!app || !data) return <p className="quiet">Loading</p>;
  return (
    <main className={mode}>
      {data.view === "picking"
        ? <Picker key={JSON.stringify(data)} app={app} start={data.criteria} startPicks={data.picks} fullscreen={mode === "fullscreen"} />
        : <Homes app={app} homes={data.homes} criteria={data.criteria} />}
      <footer className="quiet">Test version. Homes and drawings are made up.</footer>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Screen />);

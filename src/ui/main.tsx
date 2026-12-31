import { type App as Host, useApp } from "@modelcontextprotocol/ext-apps/react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ScreenData } from "../core/types.ts";
import { Homes } from "./homes.tsx";
import { Picker } from "./picker.tsx";

function Screen() {
  const [data, setData] = useState<ScreenData>();
  const [mode, setMode] = useState("inline");
  const [problem, setProblem] = useState("");
  const { app, error } = useApp({
    appInfo: { name: "dream-house", version: "0.1.0" },
    capabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    onAppCreated: (app) => {
      app.ontoolresult = (result) => {
        const read = ScreenData.safeParse(result.structuredContent);
        setData(read.data);
        const first = result.content?.[0];
        setProblem(read.success ? "" : result.isError && first?.type === "text" ? first.text : "We got an answer we can't read");
      };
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
  if (problem) return <p role="alert">{problem}</p>;
  if (!app || !data) return <p className="quiet">Loading</p>;
  return (
    <main className={mode}>
      {data.view === "picking"
        ? <Picker key={JSON.stringify(data)} app={app} start={data.criteria} startPicks={data.picks} fullscreen={mode === "fullscreen"} />
        : <Homes key={JSON.stringify(data)} app={app} start={{
            criteria: data.criteria, result: { total: data.homes.length, relaxed: [], homes: data.homes, byPlace: [] },
          }} />}
      <footer className="quiet">Test version. These homes are made up.</footer>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Screen />);

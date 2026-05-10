import { Toolbar } from "./components/Toolbar";
import { CodePanel } from "./components/CodePanel";
import { Canvas } from "./components/Canvas";
import { Toasts } from "./components/Toasts";

export default function App() {
  return (
    <div className="h-screen w-screen flex flex-col bg-gray-50">
      <Toolbar />
      <div className="flex-1 flex min-h-0">
        <div className="w-[420px] min-w-[300px]">
          <CodePanel />
        </div>
        <div className="flex-1">
          <Canvas />
        </div>
      </div>
      <Toasts />
    </div>
  );
}

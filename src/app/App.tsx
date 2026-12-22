import "./theme.css";
import { Embed } from "./shell/Embed";
import { Shell } from "./shell/Shell";
import { testParams } from "./testparams";

export function App() {
  return testParams.embed ? <Embed /> : <Shell />; // VN-WEB-007
}

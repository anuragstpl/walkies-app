import "@fontsource/fredoka/400.css";
import "@fontsource/fredoka/500.css";
import "@fontsource/fredoka/600.css";
import "@fontsource/fredoka/700.css";
import "./styles.css";
import { banner, setupChrome } from "./kit/native";
import { currentScreen, go, onScreenChange } from "./kit/ui";
import { titleScreen } from "./screens";
import { installTestHooks } from "./testhooks";

onScreenChange((s) => void banner(s.banner));
history.pushState({ g: 1 }, "");
window.addEventListener("popstate", () => {
  if (currentScreen()?.back?.()) history.pushState({ g: 1 }, "");
});
installTestHooks();
setupChrome("#EAF4DC", false)
  .catch((e) => console.warn("chrome", e))
  .finally(() => go(titleScreen()));

import { Composition } from "remotion";
import { Promo } from "./Promo";
import { FPS, TOTAL } from "./theme";

export const RemotionRoot: React.FC = () => (
  <Composition id="BreezePromo" component={Promo} width={1920} height={1080} fps={FPS} durationInFrames={TOTAL} />
);

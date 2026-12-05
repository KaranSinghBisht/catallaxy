import { CoinFlights } from "./coins/CoinFlights";
import { CoinStacks } from "./coins/CoinStacks";
import type { Layout } from "./layout";
import { Crowd } from "./minds/Crowd";
import { Minds } from "./minds/Minds";
import { Spotlight } from "./minds/Spotlight";
import { ThoughtPicker } from "./minds/ThoughtPicker";
import { Balcony } from "./room/Balcony";
import { Board } from "./room/Board";
import { ClientOffice } from "./room/ClientOffice";
import { Desks } from "./room/Desks";
import { Lift } from "./room/Lift";
import { Podium } from "./room/Podium";
import { Props } from "./room/Props";
import { Room } from "./room/Room";
import { Rugs } from "./room/Rugs";
import { ScoreStamp } from "./room/ScoreStamp";
import { Vault } from "./room/Vault";

/** Everything on the floor: the room and its fittings, then the minds, their effects and their coins. */
export function Floor({ layout }: { readonly layout: Layout }) {
  return (
    <>
      <Room />
      <Rugs layout={layout} />
      <Desks layout={layout} />
      <Board layout={layout} />
      <Podium layout={layout} />
      <Lift />
      <Vault layout={layout} />
      <ClientOffice layout={layout} />
      <ScoreStamp layout={layout} />
      <Balcony layout={layout} />
      <Props />
      <Minds />
      <Crowd />
      <Spotlight />
      <ThoughtPicker />
      <CoinStacks layout={layout} />
      <CoinFlights />
    </>
  );
}

import { it, expect } from "vitest";
import { rmSync } from "node:fs";
import sharp from "sharp";
import { createApp } from "../server/app.js";
import { config } from "./helpers.js";

it("Сервер уменьшает кадр до 32×32 и отдаёт аватар другим игрокам", async () => {
  const c = config(),
    { app, engine } = await createApp(c);
  try {
    const tile = await sharp({
      create: { width: 128, height: 128, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    const avatarImage = "data:image/png;base64," + tile.toString("base64");
    const created = await app.inject({
      method: "POST",
      url: "/api/rooms",
      payload: { nickname: "Первый", avatarImage },
    });
    expect(created.statusCode).toBe(200);
    const room = engine.get(created.json().code);
    const joined = await app.inject({
      method: "POST",
      url: "/api/rooms/" + room.code + "/join",
      payload: { nickname: "Второй" },
    });
    const shared = joined.json().players[0].avatarImage;
    expect(
      await sharp(Buffer.from(shared.split(",")[1], "base64")).metadata(),
    ).toMatchObject({ width: 32, height: 32, format: "png" });
    expect(engine.store.load()[0].players[0].avatarImage).toBe(shared);
    const url = "/api/rooms/" + room.code + "/avatar";
    expect(
      (await app.inject({ method: "POST", url, payload: { avatarImage } }))
        .statusCode,
    ).toBe(401);
    const headers = {
      cookie: String(joined.headers["set-cookie"]).split(";")[0],
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url,
          headers,
          payload: { avatarImage: "data:image/png;base64,YWJj" },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url,
          headers,
          payload: { avatarImage },
        })
      ).statusCode,
    ).toBe(200);
    expect(engine.view(room, room.players[0]).players[1].avatarImage).toBe(
      shared,
    );
  } finally {
    await app.close();
    rmSync(c.dataDir, { recursive: true, force: true });
  }
});

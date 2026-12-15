import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import { createClient } from "jsr:@supabase/supabase-js@2.49.8";
import * as kv from "./kv_store.tsx";

// Match the function name shown in this Make project's Supabase dashboard.
const PREFIX = "/make-server-c44276a8";
const app = new Hono();

const defaultRooms = [
  { id: "A101", name: "Private pool villa", price: 320000, capacity: 4, active: true },
  { id: "A102", name: "Ocean terrace", price: 340000, capacity: 4, active: true },
  { id: "A201", name: "Panorama suite", price: 380000, capacity: 4, active: true },
  { id: "A301", name: "Hinoki · No cooking", price: 420000, capacity: 3, active: true },
  { id: "B201", name: "Hinoki sanctuary", price: 400000, capacity: 4, active: true },
  { id: "B202", name: "Horizon room", price: 360000, capacity: 4, active: true },
  { id: "B301", name: "Hinoki grand suite", price: 520000, capacity: 6, active: true },
];

app.use("*", logger(console.log));
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization", "apikey", "x-client-info"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

const supabase = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const datesBetween = (start: string, nights: number) =>
  Array.from({ length: nights }, (_, index) => {
    const date = new Date(`${start}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });

const getRooms = async () => {
  const stored = await kv.get("config:rooms");
  if (stored) return stored;
  await kv.set("config:rooms", defaultRooms);
  return defaultRooms;
};

const getProfile = async (id: string) => kv.get(`profile:${id}`);

const currentUser = async (c: any) => {
  const token = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await supabase().auth.getUser(token);
  if (error || !data.user) return null;
  let profile = await getProfile(data.user.id);
  if (!profile) {
    profile = {
      id: data.user.id,
      email: data.user.email,
      name: data.user.user_metadata?.name || data.user.email?.split("@")[0] || "회원",
      phone: data.user.user_metadata?.phone || "",
      role: "member",
      status: "active",
      createdAt: data.user.created_at,
    };
    await kv.set(`profile:${data.user.id}`, profile);
  }
  return { auth: data.user, profile };
};

const requireUser = async (c: any, next: any) => {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "로그인이 필요합니다." }, 401);
  if (user.profile.status === "blocked") return c.json({ error: "정지된 계정입니다." }, 403);
  c.set("user", user);
  await next();
};

const requireAdmin = async (c: any, next: any) => {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "로그인이 필요합니다." }, 401);
  if (user.profile.role !== "admin") return c.json({ error: "관리자 권한이 필요합니다." }, 403);
  c.set("user", user);
  await next();
};

const quote = async (roomId: string, checkIn: string, nights: number, guests: number) => {
  const rooms = await getRooms();
  const room = rooms.find((item: any) => item.id === roomId && item.active);
  if (!room) throw new Error("선택한 객실을 찾을 수 없습니다.");
  if (!checkIn || nights < 1 || nights > 30) throw new Error("예약 날짜를 확인해 주세요.");
  if (guests < 1 || guests > room.capacity) throw new Error(`최대 ${room.capacity}명까지 예약할 수 있습니다.`);

  const dates = datesBetween(checkIn, nights);
  const today = new Date().toISOString().slice(0, 10);
  if (dates[0] < today) throw new Error("지난 날짜는 예약할 수 없습니다.");

  const blocks = await kv.mget(dates.map((date) => `inventory:${roomId}:${date}`));
  if (blocks.length) throw new Error("선택한 일정에 이미 예약되었거나 판매 중지된 날짜가 있습니다.");

  const rules = (await kv.get("config:rules")) || [];
  const matchingRules = rules.filter(
    (rule: any) =>
      rule.active &&
      (!rule.roomId || rule.roomId === roomId) &&
      dates.some((date) => date >= rule.startDate && date <= rule.endDate),
  );
  const blocked = matchingRules.find((rule: any) => rule.type === "closed");
  if (blocked) throw new Error("선택한 일정에 판매 중지일이 포함되어 있습니다.");
  const minStay = Math.max(1, ...matchingRules.map((rule: any) => Number(rule.minNights || 1)));
  if (nights < minStay) throw new Error(`선택한 일정은 최소 ${minStay}박 예약이 필요합니다.`);

  const adjustment = matchingRules.reduce((sum: number, rule: any) => sum + Number(rule.adjustment || 0), 0);
  const nightlyRate = Math.max(0, room.price + adjustment);
  const extraGuestFee = Math.max(guests - 2, 0) * 50000 * nights;
  return { room, dates, nights, guests, nightlyRate, extraGuestFee, total: nightlyRate * nights + extraGuestFee };
};

app.get(`${PREFIX}/health`, (c) => c.json({ status: "ok" }));

app.get(`${PREFIX}/public`, async (c) => {
  const [rooms, content] = await Promise.all([getRooms(), kv.get("config:content")]);
  return c.json({ rooms, content: content || {} });
});

app.post(`${PREFIX}/quote`, async (c) => {
  try {
    const body = await c.req.json();
    return c.json(await quote(body.roomId, body.checkIn, Number(body.nights), Number(body.guests)));
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "요금을 확인하지 못했습니다." }, 400);
  }
});

app.use(`${PREFIX}/me`, requireUser);
app.get(`${PREFIX}/me`, async (c) => c.json(c.get("user").profile));
app.patch(`${PREFIX}/me`, async (c) => {
  const user = c.get("user");
  const body = await c.req.json();
  const profile = {
    ...user.profile,
    name: String(body.name || user.profile.name).slice(0, 60),
    phone: String(body.phone || user.profile.phone || "").slice(0, 30),
    updatedAt: new Date().toISOString(),
  };
  await kv.set(`profile:${user.auth.id}`, profile);
  return c.json(profile);
});

app.post(`${PREFIX}/bootstrap-admin`, requireUser, async (c) => {
  const user = c.get("user");
  const { code } = await c.req.json();
  if (!code || code !== Deno.env.get("ADMIN_SETUP_CODE")) {
    return c.json({ error: "관리자 설정 코드가 올바르지 않습니다." }, 403);
  }
  const profile = { ...user.profile, role: "admin", updatedAt: new Date().toISOString() };
  await kv.set(`profile:${user.auth.id}`, profile);
  return c.json(profile);
});

app.use(`${PREFIX}/bookings/*`, requireUser);
app.get(`${PREFIX}/bookings/mine`, async (c) => {
  const user = c.get("user");
  const items = await kv.getByPrefix(`user-booking:${user.auth.id}:`);
  return c.json(items.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt)));
});

app.post(`${PREFIX}/bookings`, async (c) => {
  try {
    const user = c.get("user");
    const body = await c.req.json();
    const priced = await quote(body.roomId, body.checkIn, Number(body.nights), Number(body.guests));
    const id = crypto.randomUUID();
    const checkOutDate = new Date(`${body.checkIn}T12:00:00Z`);
    checkOutDate.setUTCDate(checkOutDate.getUTCDate() + priced.nights);
    const booking = {
      id,
      userId: user.auth.id,
      guestName: user.profile.name,
      guestEmail: user.profile.email,
      roomId: priced.room.id,
      roomName: priced.room.name,
      checkIn: body.checkIn,
      checkOut: checkOutDate.toISOString().slice(0, 10),
      nights: priced.nights,
      guests: priced.guests,
      total: priced.total,
      status: "confirmed",
      paymentStatus: "demo_paid",
      paymentMethod: "demo",
      transactionId: `DEMO-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    await kv.mset(
      [
        `booking:${id}`,
        `user-booking:${user.auth.id}:${id}`,
        ...priced.dates.map((date: string) => `inventory:${priced.room.id}:${date}`),
      ],
      [booking, booking, ...priced.dates.map(() => ({ type: "booking", bookingId: id }))],
    );
    return c.json(booking, 201);
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "예약을 완료하지 못했습니다." }, 400);
  }
});

app.post(`${PREFIX}/bookings/:id/cancel`, async (c) => {
  const user = c.get("user");
  const booking = await kv.get(`booking:${c.req.param("id")}`);
  if (!booking || booking.userId !== user.auth.id) return c.json({ error: "예약을 찾을 수 없습니다." }, 404);
  if (booking.status === "cancelled") return c.json(booking);
  const updated = {
    ...booking,
    status: "cancelled",
    paymentStatus: "demo_refunded",
    cancelledAt: new Date().toISOString(),
  };
  const dates = datesBetween(booking.checkIn, booking.nights);
  await Promise.all([
    kv.set(`booking:${booking.id}`, updated),
    kv.set(`user-booking:${booking.userId}:${booking.id}`, updated),
    kv.mdel(dates.map((date) => `inventory:${booking.roomId}:${date}`)),
  ]);
  return c.json(updated);
});

app.use(`${PREFIX}/admin/*`, requireAdmin);
app.get(`${PREFIX}/admin/dashboard`, async (c) => {
  const [profiles, bookings, rooms, rules, content] = await Promise.all([
    kv.getByPrefix("profile:"),
    kv.getByPrefix("booking:"),
    getRooms(),
    kv.get("config:rules"),
    kv.get("config:content"),
  ]);
  return c.json({
    profiles,
    bookings: bookings.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt)),
    rooms,
    rules: rules || [],
    content: content || {},
  });
});

app.put(`${PREFIX}/admin/rooms`, async (c) => {
  const rooms = await c.req.json();
  if (!Array.isArray(rooms) || !rooms.length) return c.json({ error: "객실 정보가 필요합니다." }, 400);
  await kv.set("config:rooms", rooms);
  return c.json(rooms);
});

app.put(`${PREFIX}/admin/rules`, async (c) => {
  const rules = await c.req.json();
  if (!Array.isArray(rules)) return c.json({ error: "일정 조건 형식이 올바르지 않습니다." }, 400);
  await kv.set("config:rules", rules);
  return c.json(rules);
});

app.put(`${PREFIX}/admin/content`, async (c) => {
  const content = await c.req.json();
  await kv.set("config:content", content);
  return c.json(content);
});

app.patch(`${PREFIX}/admin/profiles/:id`, async (c) => {
  const profile = await getProfile(c.req.param("id"));
  if (!profile) return c.json({ error: "회원을 찾을 수 없습니다." }, 404);
  const body = await c.req.json();
  const updated = {
    ...profile,
    role: body.role === "admin" ? "admin" : "member",
    status: body.status === "blocked" ? "blocked" : "active",
    updatedAt: new Date().toISOString(),
  };
  await kv.set(`profile:${profile.id}`, updated);
  return c.json(updated);
});

app.patch(`${PREFIX}/admin/bookings/:id`, async (c) => {
  const booking = await kv.get(`booking:${c.req.param("id")}`);
  if (!booking) return c.json({ error: "예약을 찾을 수 없습니다." }, 404);
  const body = await c.req.json();
  const updated = { ...booking, status: body.status || booking.status, updatedAt: new Date().toISOString() };
  if (updated.status === "cancelled" && booking.status !== "cancelled") {
    updated.paymentStatus = "demo_refunded";
    await kv.mdel(datesBetween(booking.checkIn, booking.nights).map((date) => `inventory:${booking.roomId}:${date}`));
  }
  await Promise.all([
    kv.set(`booking:${booking.id}`, updated),
    kv.set(`user-booking:${booking.userId}:${booking.id}`, updated),
  ]);
  return c.json(updated);
});

Deno.serve(app.fetch);

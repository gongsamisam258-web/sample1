import { useEffect, useMemo, useState } from "react";
import Portal from "./Portal";
import { api, getSession, Room } from "./api";

const brandName = "sample pension";

const rooms = [
  ["A101", "Private pool villa", 320000, "32% 50%"],
  ["A102", "Ocean terrace", 340000, "68% 50%"],
  ["A201", "Panorama suite", 380000, "45% 50%"],
  ["A301", "Hinoki · No cooking", 420000, "75% 45%"],
  ["B201", "Hinoki sanctuary", 400000, "55% 50%"],
  ["B202", "Horizon room", 360000, "25% 50%"],
  ["B301", "Hinoki grand suite", 520000, "82% 50%"],
] as const;

const faqs = [
  [
    "체크인과 체크아웃 시간은 언제인가요?",
    "체크인은 오후 3시부터, 체크아웃은 오전 11시까지입니다. 여유로운 객실 정비를 위해 시간을 지켜주세요.",
  ],
  [
    "아이와 함께 머물 수 있나요?",
    "모든 연령의 아이와 함께 머무실 수 있습니다. 영유아를 포함한 총 인원이 객실별 최대 인원을 넘지 않도록 예약해 주세요.",
  ],
  [
    "반려동물 동반이 가능한가요?",
    "쾌적한 객실 환경 유지를 위해 반려동물 동반은 어렵습니다. 도움이 필요한 안내견은 예약 전 문의해 주세요.",
  ],
  [
    "바비큐와 조식은 어떻게 신청하나요?",
    "예약 과정의 옵션에서 프라이빗 다이닝과 조식을 추가하실 수 있습니다. 이용 하루 전까지 사전 신청이 필요합니다.",
  ],
];

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <a className={`brand ${compact ? "compact" : ""}`} href="#home" aria-label={`${brandName} 홈`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="29" />
        <path d="M17 43 32 16l15 27M23 33h18M32 16v36" />
      </svg>
      <span>
        <strong lang="en">{brandName}</strong>
        <small>PRIVATE STAY · GOSEONG</small>
      </span>
    </a>
  );
}

const Arrow = () => (
  <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12h13M14 7l5 5-5 5" />
  </svg>
);

export default function App() {
  const [menu, setMenu] = useState(false);
  const [roomIndex, setRoomIndex] = useState(0);
  const [nights, setNights] = useState(1);
  const [guests, setGuests] = useState(2);
  const [faq, setFaq] = useState(0);
  const [top, setTop] = useState(false);
  const [checkIn, setCheckIn] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    return date.toISOString().slice(0, 10);
  });
  const [roomData, setRoomData] = useState<Room[]>(
    rooms.map((room) => ({ id: room[0], name: room[1], price: room[2], capacity: 6, active: true })),
  );
  const [content, setContent] = useState<Record<string, string>>({});
  const [bookingStatus, setBookingStatus] = useState("");
  const [bookingBusy, setBookingBusy] = useState(false);
  const selected = roomData[roomIndex] ?? roomData[0]!;
  const total = useMemo(
    () => selected.price * nights + Math.max(guests - 2, 0) * 50000 * nights,
    [selected, nights, guests],
  );

  useEffect(() => {
    const onScroll = () => setTop(window.scrollY > 700);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const load = () =>
      api<{ rooms: Room[]; content: Record<string, string> }>("/public")
        .then((data) => {
          setRoomData(data.rooms.filter((room) => room.active));
          setContent(data.content || {});
        })
        .catch(() => {});
    load();
    window.addEventListener("casa:content-changed", load);
    return () => window.removeEventListener("casa:content-changed", load);
  }, []);

  const reserve = async () => {
    if (!getSession()) {
      window.dispatchEvent(new CustomEvent("casa:portal", { detail: "auth" }));
      setBookingStatus("예약을 계속하려면 로그인해 주세요.");
      return;
    }
    setBookingBusy(true);
    setBookingStatus("");
    try {
      const quote = await api<{ total: number }>("/quote", {
        method: "POST",
        body: JSON.stringify({ roomId: selected.id, checkIn, nights, guests }),
      });
      if (!confirm(`총 ${quote.total.toLocaleString("ko-KR")}원을 데모 결제로 예약할까요?`)) return;
      const booking = await api<{ id: string }>("/bookings", {
        method: "POST",
        body: JSON.stringify({ roomId: selected.id, checkIn, nights, guests }),
      });
      setBookingStatus(`예약이 확정되었습니다. 예약번호 ${booking.id.slice(0, 8).toUpperCase()}`);
    } catch (error) {
      setBookingStatus(error instanceof Error ? error.message : "예약을 처리하지 못했습니다.");
    } finally {
      setBookingBusy(false);
    }
  };

  const closeMenu = () => setMenu(false);

  return (
    <div className="site">
      <header className="header">
        <div className="header-inner">
          <Logo compact />
          <nav className={menu ? "nav open" : "nav"} aria-label="주요 메뉴">
            <a href="#story" onClick={closeMenu}>
              ABOUT US
            </a>
            <div className="nav-drop">
              <a href="#rooms" onClick={closeMenu}>
                ACCOMMODATION
              </a>
              <div className="drop-panel">
                <b>ROOMS</b>
                {rooms.map((room) => (
                  <a href="#rooms" key={room[0]}>
                    {room[0]}
                  </a>
                ))}
              </div>
            </div>
            <a href="#reservation" onClick={closeMenu}>
              RESERVATION
            </a>
            <a href="#kitchen" onClick={closeMenu}>
              ABA LOUNGE
            </a>
            <a href="#kitchen" onClick={closeMenu}>
              CAFÉ
            </a>
            <a href="#location" onClick={closeMenu}>
              LOCATION
            </a>
          </nav>
          <div className="header-actions">
            <button className="header-member" onClick={() => window.dispatchEvent(new CustomEvent("casa:portal", { detail: "account" }))}>MEMBER</button>
            <a className="header-book" href="#reservation">BOOK NOW</a>
          </div>
          <button
            className={menu ? "menu-toggle active" : "menu-toggle"}
            onClick={() => setMenu(!menu)}
            aria-label="메뉴 열기"
            aria-expanded={menu}
          >
            <i />
            <i />
          </button>
        </div>
      </header>

      <main>
        <section className="hero" id="home" style={content.heroImage ? { backgroundImage: `url("${content.heroImage}")` } : undefined}>
          <div className="hero-copy">
            <p className="eyebrow" lang="en">A PRIVATE ADDRESS BY THE EAST SEA</p>
            <h1>
              머무는 순간,
              <br />
              바다가 작품이 됩니다
            </h1>
            <p className="hero-subtitle" lang="en">{brandName}</p>
            <p className="hero-desc">
              강원 고성의 고요한 해안, 오직 일곱 개의 객실로 완성한 프라이빗 스테이.
            </p>
            <a className="text-link" href="#rooms" lang="en">
              <span>EXPLORE THE STAY</span>
              <Arrow />
            </a>
          </div>
          <div className="hero-foot">
            <span>38° 18′ N &nbsp; 128° 32′ E</span>
            <span>
              <i /> SCROLL TO DISCOVER
            </span>
          </div>
        </section>

        <section className="intro section" id="story">
          <div className="index">01</div>
          <div className="intro-copy">
            <p className="eyebrow dark" lang="en">{brandName} · ABOUT US</p>
            <h2>
              쉼의 본질만을 남긴
              <br />
              바다 앞의 작은 집
            </h2>
            <p>
              <span lang="en">{brandName}</span>은 풍경과 건축, 빛과 시간이 자연스럽게 이어지는 곳입니다. 과장된 장식 대신
              고요한 여백을, 정해진 서비스 대신 당신만의 속도를 제안합니다.
            </p>
          </div>
          <div className="intro-image">
            <img src={content.suiteImage || "/images/casa-suite.png"} alt="동해 바다를 향해 열린 스위트 객실" />
            <div>
              <span>THE SUITE</span>
              <span>OCEAN · LIGHT · SILENCE</span>
            </div>
          </div>
        </section>

        <section className="rooms" id="rooms">
          <div className="rooms-head section">
            <div>
              <p className="eyebrow">ACCOMMODATION</p>
              <h2>
                Seven rooms,
                <br />
                seven ways to pause.
              </h2>
            </div>
            <p>각기 다른 바다의 표정과 쉼의 방식을 담은 일곱 개의 프라이빗 룸을 만나보세요.</p>
          </div>
          <div className="room-grid">
            {rooms.slice(0, 4).map((room, index) => (
              <article className="room-card" key={room[0]}>
                <div className="room-photo" style={{ backgroundPosition: room[3] }} />
                <div className="room-info">
                  <span>0{index + 1}</span>
                  <div>
                    <h3>{room[0]}</h3>
                    <p>{room[1]}</p>
                  </div>
                  <button
                    aria-label={`${room[0]} 예약하기`}
                    onClick={() => {
                      setRoomIndex(index);
                      document
                        .querySelector("#reservation")
                        ?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    <Arrow />
                  </button>
                </div>
              </article>
            ))}
          </div>
          <a className="all-rooms" href="#reservation">
            VIEW ALL 7 ROOMS <Arrow />
          </a>
        </section>

        <section className="design section">
          <div className="design-image">
            <img src="/images/casa-hero.png" alt="바다와 맞닿은 인피니티 풀" />
            <span>DESIGNED FOR STILLNESS</span>
          </div>
          <div className="design-copy">
            <div className="index">02</div>
            <h2 lang="en">THE DESIGN</h2>
            <p className="section-signature" lang="en">{brandName}</p>
            <h3>
              자연을 방해하지 않는
              <br />
              절제된 건축
            </h3>
            <p className="design-description">
              수평선의 결을 따라 낮게 놓인 건축, 따뜻한 우드와 묵직한 스톤, 그리고 시간에 따라
              공간의 표정을 바꾸는 빛. 모든 요소는 온전한 휴식을 위해 존재합니다.
            </p>
            <dl>
              <div>
                <dt>07</dt>
                <dd>PRIVATE ROOMS</dd>
              </div>
              <div>
                <dt>01</dt>
                <dd>OCEAN HORIZON</dd>
              </div>
              <div>
                <dt>24H</dt>
                <dd>QUIET MOMENTS</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="kitchen" id="kitchen">
          <div className="kitchen-inner section">
            <p className="eyebrow">ABA LOUNGE · CAFÉ</p>
            <h2 lang="en">THE KITCHEN</h2>
            <p className="section-signature" lang="en">{brandName}</p>
            <p className="kitchen-lead">
              바다와 계절에서 영감을 받은 한 접시.
              <br />
              머무는 동안의 맛있는 순간을 준비합니다.
            </p>
            <div className="dining">
              <article>
                <span>01</span>
                <h3 lang="en">Morning Table</h3>
                <p>로컬 식재료로 정성스럽게 차린 조식을 객실로 전해드립니다.</p>
              </article>
              <article>
                <span>02</span>
                <h3 lang="en">ABA Lounge</h3>
                <p>와인과 계절 안주를 즐기는 투숙객 전용 라운지입니다.</p>
              </article>
              <article>
                <span>03</span>
                <h3 lang="en">Café</h3>
                <p>수평선을 바라보며 즐기는 스페셜티 커피와 디저트.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="reservation section" id="reservation">
          <div className="reservation-head">
            <p className="eyebrow dark">DIRECT BOOKING</p>
            <h2>
              당신의 쉼을
              <br />
              예약하세요
            </h2>
            <p>공식 홈페이지 예약 시 가장 좋은 혜택과 유연한 예약 지원을 제공합니다.</p>
          </div>
          <div className="booking">
            <label>
              <span>ROOM</span>
              <select value={roomIndex} onChange={(e) => setRoomIndex(Number(e.target.value))}>
                {roomData.map((room, i) => (
                  <option value={i} key={room.id}>
                    {room.id}
                  </option>
                ))}
              </select>
              <small>{selected.name}</small>
            </label>
            <label>
              <span>CHECK IN</span>
              <input type="date" value={checkIn} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setCheckIn(e.target.value)} />
            </label>
            <label>
              <span>NIGHTS</span>
              <select value={nights} onChange={(e) => setNights(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}박
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>GUESTS</span>
              <select value={guests} onChange={(e) => setGuests(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}명
                  </option>
                ))}
              </select>
            </label>
            <div className="total">
              <span>ESTIMATED TOTAL</span>
              <strong>{total.toLocaleString("ko-KR")}원</strong>
              <small>세금 및 기본 서비스 포함</small>
            </div>
            <button className="booking-button" disabled={bookingBusy} onClick={reserve}>
              {bookingBusy ? "PROCESSING..." : "CHECK & DEMO PAY"} <Arrow />
            </button>
          </div>
          {bookingStatus && <p className="booking-status" role="status">{bookingStatus}</p>}
          <p className="booking-note">
            히노끼로 표시된 객실은 프라이빗 히노끼 욕조가 설치되어 있습니다. 정확한 요금은 날짜 선택
            후 확인됩니다.
          </p>
        </section>

        <section className="faq-section section">
          <div>
            <p className="eyebrow dark">BEFORE YOUR STAY</p>
            <h2 lang="en">FAQ</h2>
            <p className="faq-subtitle">자주 묻는 질문</p>
          </div>
          <div className="faq-list">
            {faqs.map(([question, answer], index) => (
              <article className={faq === index ? "faq-item open" : "faq-item"} key={question}>
                <button
                  onClick={() => setFaq(faq === index ? -1 : index)}
                  aria-expanded={faq === index}
                >
                  <span>0{index + 1}</span>
                  <strong>{question}</strong>
                  <i />
                </button>
                <div>
                  <p>{answer}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="location" id="location">
          <div
            className="location-photo"
            role="img"
            aria-label={`강원 고성 해안의 ${brandName} 위치`}
            style={content.locationImage ? { backgroundImage: `url("${content.locationImage}")` } : undefined}
          />
          <div className="location-info">
            <p className="eyebrow">LOCATION</p>
            <h2>
              고요한 바다와
              <br />
              가장 가까운 곳
            </h2>
            <p className="address">
              강원특별자치도 고성군
              <br />
              해안길 101, <span lang="en">{brandName}</span>
            </p>
            <div className="location-row">
              <span>BY CAR</span>
              <p>
                서울양양고속도로 이용
                <br />
                속초IC에서 약 25분
              </p>
            </div>
            <div className="location-row">
              <span>CONTACT</span>
              <p>
                033 000 0000
                <br />
                stay@casadelaya.kr
              </p>
            </div>
            <a className="text-link" href="https://map.kakao.com" target="_blank" rel="noreferrer">
              OPEN IN MAP <Arrow />
            </a>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-watermark" aria-hidden="true">SP</div>
        <div className="footer-top">
          <Logo />
          <div>
            <a href="#story">ABOUT</a>
            <a href="#rooms">ROOMS</a>
            <a href="#reservation">RESERVATION</a>
            <a href="#location">LOCATION</a>
          </div>
        </div>
        <div className="footer-bottom">
          <p>
            상호 <span lang="en">{brandName}</span> · 대표 AYA · 사업자등록번호 000-00-00000
            <br />
            강원특별자치도 고성군 해안길 101 · 033-000-0000 · stay@casadelaya.kr
          </p>
          <p lang="en">© 2026 {brandName}. ALL RIGHTS RESERVED.</p>
        </div>
      </footer>
      <button
        className={top ? "top-button show" : "top-button"}
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        aria-label="맨 위로 이동"
      >
        <span>↑</span>TOP
      </button>
      <Portal brandName={brandName} />
    </div>
  );
}

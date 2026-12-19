import { useEffect, useState } from "react";
import { ChevronRight, History, Search, Trophy } from "lucide-react";
import { api } from "../api";
import { money, ErrorText } from "../shared";
import { useText } from "../i18n";

export default function Archive({ members, open }) {
  const t = useText();
  const [q, query] = useState(""),
    [page, changePage] = useState(1);
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  const [retry, attempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError("");
    setData(null);
    const timer = setTimeout(
      async () => {
        try {
          const response = await api(
            "/api/history?" + new URLSearchParams({ q, page }),
          );
          if (!cancelled) setData(response);
        } catch {
          if (!cancelled) setError("Connection interrupted. Please try again.");
        }
      },
      q ? 220 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, page, retry]);
  return (
    <div className="archiveList stack">
      <label className="searchArchive">
        <Search />
        <input
          type="search"
          maxLength={72}
          value={q}
          placeholder={t("Search by auction or group", "नीलामी या समूह खोजें")}
          aria-label={t("Search history", "इतिहास खोजें")}
          onChange={(e) => {
            query(e.target.value);
            changePage(1);
          }}
        />
      </label>
      {error ? (
        <>
          <ErrorText text={error} />
          <button className="secondary" onClick={() => attempt((n) => n + 1)}>
            {t("Try again", "फिर कोशिश करें")}
          </button>
        </>
      ) : !data ? (
        <p role="status">{t("Loading history…", "इतिहास खुल रहा है…")}</p>
      ) : (
        <section className="panel rooms">
          {!data.items.length && (
            <div className="empty">
              {q
                ? t("No matching auctions.", "कोई नीलामी नहीं मिली।")
                : t(
                    "Ended auctions will appear here.",
                    "समाप्त नीलामियाँ यहाँ दिखेंगी।",
                  )}
            </div>
          )}
          {data.items.map((a) => (
            <button
              key={a.token}
              className="listrow archiveRow"
              onClick={() => open(a.token)}
            >
              <span className="symbol">
                <History />
              </span>
              <div className="grow">
                <b>{a.name}</b>
                <small>
                  {new Date(a.start * 1000).toLocaleString(
                    t("en-IN", "hi-IN"),
                    { dateStyle: "medium", timeStyle: "short" },
                  )}
                </small>
                <small>
                  {a.bidders}/{a.count} {t("members bid", "सदस्यों ने बोली लगाई")}{" "}
                  · {a.bids}{" "}
                  {a.bids === 1 ? t("bid", "बोली") : t("bids", "बोलियाँ")}
                </small>
                {a.winner && (
                  <div className="archiveWinner">
                    <Trophy />
                    {members.find((m) => m.id === a.winner)?.name} ·{" "}
                    {money(a.payout)}
                  </div>
                )}
              </div>
              <span className="badge">
                {a.expired ? t("Link closed", "लिंक बंद") : t("Ended", "समाप्त")}
              </span>
              <ChevronRight />
            </button>
          ))}
        </section>
      )}
      {data?.total > data?.page_size && (
        <div className="between">
          <button
            className="secondary"
            disabled={page === 1}
            onClick={() => changePage(page - 1)}
          >
            {t("Previous", "पिछला")}
          </button>
          <span>
            {page} / {Math.ceil(data.total / data.page_size)}
          </span>
          <button
            className="secondary"
            disabled={page * data.page_size >= data.total}
            onClick={() => changePage(page + 1)}
          >
            {t("Next", "अगला")}
          </button>
        </div>
      )}
    </div>
  );
}

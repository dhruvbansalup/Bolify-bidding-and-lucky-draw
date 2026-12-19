import { useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX, Volume1, Play } from "lucide-react";
import { LanguageButton, useText } from "../i18n";
import { Modal } from "../shared";
import {
  available,
  subscribeSounds,
  readSounds,
  setSounds,
  sound,
} from "./engine";
import "./preferences.css";

export default function Preferences() {
  const t = useText();
  const [open, show] = useState(false);
  const prefs = useSyncExternalStore(subscribeSounds, readSounds);
  const audible = available && prefs.enabled && prefs.volume > 0;
  const Speaker = audible ? (prefs.volume < 40 ? Volume1 : Volume2) : VolumeX;
  const title = t("Sound settings", "आवाज़ की सेटिंग");
  const groups = [
    [
      "buttons",
      t("Buttons and confirmations", "बटन और पुष्टि"),
      t(
        "Taps, saved changes and errors",
        "बटन दबाने, बदलाव सहेजने और त्रुटि की ध्वनि",
      ),
    ],
    [
      "live",
      t("Live auction alerts", "नीलामी की सूचनाएँ"),
      t(
        "Bids, attendance, host actions and results",
        "बोलियाँ, उपस्थिति, संचालक के बदलाव और नतीजे",
      ),
    ],
    [
      "timer",
      t("Countdown and draw", "उलटी गिनती और ड्रॉ"),
      t("Final seconds and the draw animation", "अंतिम सेकंड और ड्रॉ की ध्वनि"),
    ],
  ];
  return (
    <>
      <div className="preferences">
        <button
          type="button"
          className="soundButton"
          data-audio-settings=""
          title={title}
          aria-label={title}
          aria-haspopup="dialog"
          onClick={() => show(true)}
        >
          <Speaker aria-hidden="true" />
        </button>
        <LanguageButton />
      </div>
      {open && (
        <Modal title={title} close={() => show(false)}>
          <div className="soundSettings" data-audio-settings="">
            {!available ? (
              <p>
                {t(
                  "This browser can’t play sound effects. All features still work.",
                  "इस ब्राउज़र में आवाज़ उपलब्ध नहीं है। बाकी सुविधाएँ काम करेंगी।",
                )}
              </p>
            ) : (
              <>
                <div className="soundLevel">
                  <div className="between">
                    <label htmlFor="volume">
                      {t("Volume", "आवाज़")} · {prefs.enabled ? prefs.volume : 0}
                      %
                    </label>
                    <button
                      type="button"
                      className="textbtn"
                      onClick={() => {
                        setSounds({
                          enabled: !audible,
                          volume: prefs.volume || 55,
                        });
                        if (!audible) sound("select", "preview");
                      }}
                    >
                      <Speaker />
                      {audible
                        ? t("Mute", "आवाज़ बंद करें")
                        : t("Unmute", "आवाज़ चालू करें")}
                    </button>
                  </div>
                  <input
                    type="range"
                    id="volume"
                    min="0"
                    max="100"
                    step="1"
                    aria-label={t("Volume", "आवाज़")}
                    value={prefs.enabled ? prefs.volume : 0}
                    onChange={(e) =>
                      setSounds({
                        enabled: true,
                        volume: Number(e.target.value),
                      })
                    }
                    onKeyUp={() => sound("select", "preview")}
                    onPointerUp={() => sound("select", "preview")}
                  />
                </div>
                {groups.map(([name, label, help]) => (
                  <label className="soundOption between" key={name}>
                    <span>
                      <b>{label}</b>
                      <small>{help}</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={prefs[name]}
                      aria-label={label}
                      onChange={(e) => {
                        setSounds({ [name]: e.target.checked });
                        if (e.target.checked)
                          sound(
                            { buttons: "tap", live: "bid", timer: "tick" }[
                              name
                            ],
                            name,
                          );
                      }}
                    />
                  </label>
                ))}
                <div className="dialogActions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={!audible}
                    onClick={() => sound("accepted", "preview")}
                  >
                    <Play />
                    {t("Test sound", "आवाज़ जाँचें")}
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => show(false)}
                  >
                    {t("Done", "हो गया")}
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

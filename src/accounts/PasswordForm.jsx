import { KeyRound } from "lucide-react";
import { api } from "../api";
import { Modal, ErrorText, useTask } from "../shared";
import { useText } from "../i18n";

export default function PasswordForm({ close }) {
  const t = useText(),
    { busy, run, error, err } = useTask();
  function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (data.new_password !== data.confirm_password)
      return err("Passwords do not match.");
    if (data.new_password.trim().length < 15)
      return err("Use at least 15 characters.");
    if (data.new_password === data.current_password)
      return err("Choose a different password.");
    run(async () => {
      await api("/api/host/password", data);
      history.replaceState({}, "", "/#password-changed");
      location.reload();
    });
  }
  return (
    <Modal
      title={t("Change password", "पासवर्ड बदलें")}
      close={() => {
        if (!busy) close();
      }}
    >
      <form className="stack" onSubmit={submit}>
        <p>
          {t(
            "Use at least 15 characters. You’ll sign in again on this device after saving.",
            "कम से कम 15 अक्षर रखें। बदलाव के बाद इस डिवाइस पर दोबारा साइन इन करना होगा।",
          )}
        </p>
        {[
          ["current_password", t("Current password", "मौजूदा पासवर्ड")],
          ["new_password", t("New password", "नया पासवर्ड")],
          [
            "confirm_password",
            t("Confirm new password", "नया पासवर्ड फिर से लिखें"),
          ],
        ].map(([name, label], i) => (
          <label key={name}>
            {label}
            <input
              type="password"
              name={name}
              autoComplete={i ? "new-password" : "current-password"}
              minLength={i ? 15 : 1}
              maxLength={128}
              required
            />
          </label>
        ))}
        <ErrorText text={error} />
        <div className="dialogActions">
          <button
            type="button"
            className="secondary"
            onClick={close}
            disabled={busy}
          >
            {t("Cancel", "रद्द करें")}
          </button>
          <button className="primary" disabled={busy}>
            <KeyRound />
            {t("Save password", "पासवर्ड सहेजें")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

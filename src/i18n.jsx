import React, { createContext, useContext, useState } from "react";
import { Languages } from "lucide-react";
const Language = createContext(null);
function stored() {
  try {
    return localStorage.getItem("bolify.language") === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
}
export function LanguageProvider({ children }) {
  const [lang, set] = useState(stored);
  document.documentElement.lang = lang;
  document.title =
    lang === "hi" ? "Bolify · निजी नीलामी" : "Bolify · Private bidding";
  const change = () => {
    const next = lang === "hi" ? "en" : "hi";
    try {
      localStorage.setItem("bolify.language", next);
    } catch {}
    set(next);
  };
  return (
    <Language.Provider value={{ lang, change }}>{children}</Language.Provider>
  );
}
export function useText() {
  const { lang } = useContext(Language);
  return (en, hi) => (lang === "hi" ? hi : en);
}
export function LanguageButton() {
  const { lang, change } = useContext(Language);
  return (
    <button type="button" className="language" onClick={change}>
      <Languages />
      {lang === "en" ? "हिन्दी" : "English"}
    </button>
  );
}
const errors = {
  "Resume bidding for this member first.": "पहले इस सदस्य की बोली बहाल करें।",
  "Draw is not waiting to start.": "ड्रॉ अभी शुरू नहीं कर सकते।",
  "Passwords do not match.": "दोनों पासवर्ड मेल नहीं खाते।",
  "Choose a different password.": "पुराने पासवर्ड से अलग पासवर्ड चुनें।",
  "Use at least 15 characters.": "कम से कम 15 अक्षर दर्ज करें।",
  "Host setup is restricted to the server.":
    "संचालक खाता सिर्फ़ सर्वर पर बनाया जा सकता है।",
  "Auction changed. Refresh and try again.": "नीलामी बदल गई है। पेज फिर से खोलें।",
  "Stop bidding first.": "पहले बोली रोकें।",
  "Finish the auction first.": "पहले नीलामी समाप्त करें।",
  "Confirm this action first.": "कृपया पहले पुष्टि करें।",

  "Confirm your bid first.": "पहले अपनी बोली की पुष्टि करें।",
  "Bidding is paused for you.": "आप इस नीलामी में अब बोली नहीं लगा सकते।",
  "Member not invited.": "यह सदस्य आमंत्रित नहीं है।",
  "You don't have access to this room.":
    "आपको इस नीलामी में प्रवेश की अनुमति नहीं है।",
  "Please sign in again.": "कृपया फिर से साइन इन करें।",
  "Too many attempts. Try again in 15 minutes.":
    "बहुत प्रयास हुए। 15 मिनट बाद फिर कोशिश करें।",
  "The host is already set up. Sign in instead.": "खाता बन चुका है। साइन इन करें।",
  "Enter a host name.": "संचालक का नाम दर्ज करें।",
  "Incorrect password.": "पासवर्ड गलत है।",
  "That mobile number is already in your directory.":
    "यह मोबाइल नंबर पहले से दर्ज है।",
  "No such member.": "सदस्य नहीं मिला।",
  "Check the member list.": "सदस्यों की सूची जाँचें।",
  "The minimum and increment exceed the total value.":
    "न्यूनतम बोली और बढ़ोतरी का जोड़ कुल राशि से अधिक है।",
  "Check your mobile number and invitation.": "अपना मोबाइल नंबर और निमंत्रण जाँचें।",
  "Incorrect PIN. You can also ask the host.":
    "पिन गलत है। आप संचालक से भी पूछ सकते हैं।",
  "Request expired. Ask again.": "अनुरोध की अवधि समाप्त। फिर प्रयास करें।",
  "Request closed.": "अनुरोध बंद हो गया है।",
  "Bid key already used.": "यह बोली पहले ही भेजी जा चुकी है।",
  "Bidding has closed.": "बोली बंद हो गई है।",
  "Bid changed. Check the latest amount.": "बोली बदल गई है। नई राशि देखें।",
  "Number entry has closed.": "अंक भेजने का समय समाप्त हो गया है।",
  "You already submitted a number.": "आपने अंक पहले ही भेज दिया है।",
  "That group name is already in use.": "इस नाम का समूह पहले से है।",
  "Group not found.": "समूह नहीं मिला।",
  "Group changed. Reopen the form.": "समूह बदल गया है। फ़ॉर्म दोबारा खोलें।",
  "Already invited.": "पहले से आमंत्रित हैं।",
  "Room limit reached.": "सदस्यों की अधिकतम सीमा पूरी हो गई है।",
  "Bid already reversed or missing.": "बोली पहले ही रद्द हो गई है या नहीं मिली।",
  "Enter your 10-digit mobile number.": "10 अंकों का मोबाइल नंबर डालें।",
  "Request declined. Contact your host.": "अनुरोध अस्वीकार हुआ। संचालक से संपर्क करें।",
  "Link unavailable": "लिंक उपलब्ध नहीं है",
  "Connection interrupted. Please try again.": "कनेक्शन टूट गया। फिर कोशिश करें।",
  "Check your entries and try again.": "जानकारी जाँचें और दोबारा कोशिश करें।",
  "This record already exists. Refresh and try again.":
    "जानकारी पहले से दर्ज है। पेज खोलकर फिर कोशिश करें।",
  "Request already used.": "अनुरोध पहले ही पूरा हो चुका है।",
};
export function errorText(text, t) {
  return t(
    text,
    errors[text] ||
      (/[^\x00-\x7F]/.test(text) ? text : "जानकारी जाँचें और फिर कोशिश करें।"),
  );
}

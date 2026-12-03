// Shared "Show / Hide" password input for every login and sign-up screen (Scorekeeper and Basepath).
//
// Drop-in for the app's own <input type="password" ...>: same props (value, onChange, placeholder,
// autoComplete, style, className). It renders the input inside a relative wrapper with a Show/Hide
// button on the right. The button is type="button" so it never submits the form, and it keeps focus
// handling simple (onMouseDown preventDefault so tapping it does not blur the field on a phone).
//
// A margin class on the input (mb-2 ...) is moved to the wrapper so the button stays vertically
// centred on the input itself.

const MARGIN = /(^|\s)(m[btxy]?-\S+)/g;

export function splitMargin(className) {
  const margins = [];
  const rest = String(className || "").replace(MARGIN, (m, pre, cls) => { margins.push(cls); return pre; });
  return { margin: margins.join(" "), rest: rest.replace(/\s+/g, " ").trim() };
}

export function makePasswordInput(getDeps) {
  let deps;
  return function PasswordInput(props) {
    deps = deps || getDeps();
    const { useState, jsx, jsxs } = deps;
    const [show, setShow] = useState(false);
    const { style, className, type, ...rest } = props || {};
    const { margin, rest: inputClass } = splitMargin(className);
    return jsxs("div", {
      className: ("relative w-full " + margin).trim(),
      children: [
        jsx("input", {
          ...rest,
          type: show ? "text" : "password",
          // stop phones capitalising / correcting while the password is visible
          autoCapitalize: "off", autoCorrect: "off", spellCheck: false,
          style: { ...(style || {}), paddingRight: 68 },
          className: inputClass,
        }),
        jsx("button", {
          type: "button",
          "data-testid": "pw-toggle",
          "aria-label": show ? "Hide password" : "Show password",
          "aria-pressed": show,
          onMouseDown: (e) => e.preventDefault(),
          onClick: () => setShow((s) => !s),
          style: {
            position: "absolute", top: 0, bottom: 0, right: 0, minWidth: 64,
            background: "transparent", border: "none", cursor: "pointer",
            color: "#C9CED6", fontFamily: "Inter", fontSize: 14, fontWeight: 600, letterSpacing: "0.02em",
          },
          children: show ? "Hide" : "Show",
        }),
      ],
    });
  };
}

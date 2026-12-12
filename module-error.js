// A classic script can explain why the editor failed even when file:// blocks
// ES modules. Keep the recovery action above the inactive controls on mobile.
window.showModuleError = (status, message) => {
  document.querySelectorAll("input, textarea, select, button").forEach(control => control.disabled = true);
  const notice = document.getElementById(status);
  notice.textContent = message;
  notice.setAttribute("role", "alert");
  notice.style.overflowWrap = "anywhere";
  if (location.protocol === "file:") {
    const command = document.createElement("code");
    command.textContent = "python3 -m http.server 8000 --bind 127.0.0.1";
    const link = document.createElement("a");
    link.href = "http://localhost:8000/" + location.pathname.split("/").pop();
    link.textContent = link.href;
    notice.append(" From the examples folder run ", command, " and open ", link);
  } else {
    notice.append(" Check your connection and reload.");
  }
  const title = document.querySelector("h1");
  (title.closest("header, .heading") || title).after(notice);
};

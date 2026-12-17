(function () {
  const data = window.__GALLERY__;
  const stateList = document.getElementById("state-list");
  const frame = document.getElementById("preview-frame");
  const entryGroup = document.getElementById("entry-group");
  const entryTitle = document.getElementById("entry-title");
  const entryDescription = document.getElementById("entry-description");
  const themeButtons = Array.from(document.querySelectorAll("button[data-theme]"));
  const widthButtons = Array.from(document.querySelectorAll("button[data-width]"));

  let currentId = data.entries[0].id;
  let currentTheme = "dark";
  let currentWidth = "sidebar";
  const buttons = new Map();

  function buildDocument(markup, theme) {
    return (
      '<!doctype html><html lang="en" data-theme="' +
      theme +
      '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
      data.themeCss +
      data.webviewCss +
      "</style></head><body><div class=\"lantern-root\">" +
      markup +
      "</div></body></html>"
    );
  }

  function syncControls() {
    document.body.dataset.width = currentWidth;
    for (const button of themeButtons) {
      button.classList.toggle("active", button.dataset.theme === currentTheme);
    }
    for (const button of widthButtons) {
      button.classList.toggle("active", button.dataset.width === currentWidth);
    }
  }

  function showEntry() {
    const entry = data.entries.find((item) => item.id === currentId) || data.entries[0];
    currentId = entry.id;
    entryGroup.textContent = entry.group;
    entryTitle.textContent = entry.title;
    entryDescription.textContent = entry.description;
    for (const [id, button] of buttons) {
      button.classList.toggle("active", id === currentId);
    }
    frame.srcdoc = buildDocument(data.markup[currentId] || "", currentTheme);
    document.title = "Lantern — " + entry.title;
    syncControls();
  }

  const groups = new Map();
  for (const entry of data.entries) {
    let list = groups.get(entry.group);
    if (!list) {
      list = [];
      groups.set(entry.group, list);
    }
    list.push(entry);
  }
  for (const [group, groupEntries] of groups) {
    const heading = document.createElement("div");
    heading.className = "group-title";
    heading.textContent = group;
    stateList.appendChild(heading);
    for (const entry of groupEntries) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "state-button";
      button.textContent = entry.title;
      button.addEventListener("click", () => {
        currentId = entry.id;
        window.location.hash = entry.id;
        showEntry();
      });
      buttons.set(entry.id, button);
      stateList.appendChild(button);
    }
  }

  for (const button of themeButtons) {
    button.addEventListener("click", () => {
      currentTheme = button.dataset.theme;
      showEntry();
    });
  }
  for (const button of widthButtons) {
    button.addEventListener("click", () => {
      currentWidth = button.dataset.width;
      showEntry();
    });
  }

  const fromHash = window.location.hash.replace(/^#/, "");
  if (data.entries.some((entry) => entry.id === fromHash)) currentId = fromHash;
  showEntry();
})();

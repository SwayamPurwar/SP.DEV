import { sfx } from "./audio-system";
import { toggleMatrix, toggleBlackout, initGravity } from "./easter-eggs";

// --- Firebase Imports ---

// TS global definition
declare global {
  interface Window {
    __TERMINAL_INITIALIZED__?: boolean;
    confetti?: unknown;
  }
}

export function initTerminal() {
  if (typeof window === "undefined" || window.__TERMINAL_INITIALIZED__) return;
  const terminal = document.getElementById("cmd-terminal");
  const cmdInput = document.getElementById("cmd-input") as HTMLInputElement;
  const cmdOutput = document.getElementById("cmd-output");
  
  let isTerminalOpen = false;
  let isAiMode = false;
  let hasBooted = false;
  let isVimMode = false; 

  // --- Multiplayer State Variables ---
  let onlineCount = 1;
  let isNetworkInitialized = false;
  const seenMessageIds = new Set<string>();

  // --- History Variables ---
  let commandHistory: string[] = [];
  try {
    const storedHistory: unknown = JSON.parse(localStorage.getItem("swayam_term_history") || "[]");
    if (Array.isArray(storedHistory)) {
      commandHistory = storedHistory.filter((entry): entry is string => typeof entry === "string").slice(-50);
    }
  } catch {
    // Ignore corrupt browser storage and start with an empty history.
  }
  let historyIndex = -1;
  
  if (!terminal || !cmdInput || !cmdOutput) return;
  window.__TERMINAL_INITIALIZED__ = true;

  const availableCommands = [
    "help", "ls", "cd", "pwd", "date", "history", "clear", 
    "socials", "theme", "matrix", "blackout", "gravity", "ai", "cat", "decrypt"
  ];

  window.addEventListener("keydown", (e) => {
    const loader = document.querySelector(".preloader-container") as HTMLElement;
    if (loader && loader.style.display !== "none") return; 
    if (e.key === "`" || e.key === "~") {
      e.preventDefault();
      toggleTerminal();
    }
  });

  function initGlobalNetwork() {
    if (isNetworkInitialized) return;
    isNetworkInitialized = true;

    let hasLoadedMessages = false;
    const pollNetwork = async () => {
      if (!isTerminalOpen) return;
      try {
        const response = await fetch("/api/terminal");
        if (!response.ok) return;
        const payload = await response.json() as { onlineCount: number; messages: Array<{ id: string; text: string }> };
        await fetch("/api/terminal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "presence" }),
        });
        onlineCount = payload.onlineCount || 1;
        const countDisplay = document.getElementById("network-online-count");
        if (countDisplay) countDisplay.innerText = onlineCount.toString();
        for (const message of payload.messages) {
          if (seenMessageIds.has(message.id)) continue;
          seenMessageIds.add(message.id);
          if (hasLoadedMessages) printGlobalMessage("Guest", message.text);
        }
        hasLoadedMessages = true;
      } catch { /* Terminal networking is optional. */ }
    };
    void pollNetwork();
    window.setInterval(() => void pollNetwork(), 15_000);
  }

 function toggleTerminal() {
    isTerminalOpen = !isTerminalOpen;
    if (isTerminalOpen) {
      document.body.style.overflow = "hidden";
      terminal!.classList.add("active");
      terminal!.setAttribute("aria-hidden", "false"); 
      terminal!.removeAttribute("inert");

      cmdInput.value = "";
      cmdInput.focus();
      if (sfx && sfx.playClick) sfx.playClick();
      
      initGlobalNetwork();
      
      if (!hasBooted) {
          hasBooted = true;
          cmdOutput!.innerHTML = "";
          setTimeout(() => {
            printOutput("Welcome to S.A.M. Terminal. Type 'help' to see available commands.");
            printOutput(`<span style="color: #a855f7">🌐 GLOBAL NETWORK ONLINE: [<span id="network-online-count">${onlineCount || 1}</span> anonymous users connected]</span>`, true);
            printOutput(`<span style="color: #666">Hint: Unrecognized commands are broadcast globally to everyone online.</span>`, true);
            
            const countDisplay = document.getElementById("network-online-count");
            if (countDisplay && onlineCount > 0) countDisplay.innerText = onlineCount.toString();
          }, 300);
      }
    } else {
      document.body.style.overflow = "";
      terminal!.classList.remove("active");
      terminal!.setAttribute("aria-hidden", "true");
      terminal!.setAttribute("inert", "true");
      cmdInput.blur();
    }
  }

  window.addEventListener("terminal-close", () => {
    if (isTerminalOpen) toggleTerminal();
  });

  function printOutput(text: string, isHTML = false) {
    const line = document.createElement("div");
    if (isHTML) line.innerHTML = text;
    else line.textContent = text;
    cmdOutput!.appendChild(line);
  }

  function printPrefixedOutput(labelText: string, text: string, color: string) {
    const line = document.createElement("div");
    const label = document.createElement("span");
    label.style.color = color;
    label.textContent = labelText;
    line.append(label, document.createTextNode(text));
    cmdOutput!.appendChild(line);
  }

  function printGlobalMessage(sender: string, text: string) {
    const line = document.createElement("div");
    const label = document.createElement("span");
    label.style.color = "#00d2ff";
    label.textContent = `[Global] ${sender}: `;
    line.append(label, document.createTextNode(text));
    cmdOutput!.appendChild(line);
    if (sfx?.playHover) sfx.playHover();
  }

  function navigateTo(path: string) {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }

  cmdInput.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault(); 
      const input = cmdInput.value.trim().toLowerCase();
      const match = availableCommands.find((c) => c.startsWith(input));
      if (match) cmdInput.value = match;
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (historyIndex < commandHistory.length - 1) {
        historyIndex++;
        cmdInput.value = commandHistory[commandHistory.length - 1 - historyIndex];
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIndex > 0) {
        historyIndex--;
        cmdInput.value = commandHistory[commandHistory.length - 1 - historyIndex];
      } else {
        historyIndex = -1;
        cmdInput.value = "";
      }
    } else if (e.key === "Enter") {
      const input = cmdInput.value.trim();
      if (!input) return;

      commandHistory.push(input);
      if (commandHistory.length > 50) commandHistory.shift();
      localStorage.setItem("swayam_term_history", JSON.stringify(commandHistory));

      historyIndex = -1; 

      if (isVimMode) {
        printPrefixedOutput("~ ", input, "#ccc");
        handleVimMode(input);
      } else if (isAiMode) {
        printPrefixedOutput("You: ", input, "#fff");
        processAiQuery(input);
      } else {
        const action = input.toLowerCase().split(" ")[0];
        const isLocalCmd = availableCommands.includes(action) || 
          ["whoami", "echo", "exit", "sudo", "npm", "voice", "analyze"].includes(action);

        if (isLocalCmd) {
          printOutput(`user@swayam:~$ ${input}`);
        }
        executeCommand(input); 
      }

      cmdInput.value = "";
      cmdInput.focus();
      setTimeout(() => {
        cmdOutput!.scrollTop = cmdOutput!.scrollHeight;
      }, 50);
    }
  });

  function executeCommand(cmdText: string) {
    const cmd = cmdText.toLowerCase();
    const parts = cmd.split(" ");
    const action = parts[0];
    const arg = parts.slice(1).join(" "); 

    switch (action) {
      case "help":
        const helpHTML = `
                <div style="color: #666; margin-bottom: 5px; margin-top: 5px;">--- BASIC COMMANDS ---</div>
                <div><span style="color: var(--accent); width: 100px; display: inline-block;">ls</span>       List directory contents</div>
                <div><span style="color: var(--accent); width: 100px; display: inline-block;">cd</span>       Change directory</div>
                <div><span style="color: var(--accent); width: 100px; display: inline-block;">pwd</span>      Print working directory</div>
                <div><span style="color: var(--accent); width: 100px; display: inline-block;">clear</span>    Clear terminal screen</div>
                <div><span style="color: var(--accent); width: 100px; display: inline-block;">cat</span>      Read a file</div>
                <div style="color: #666; margin-bottom: 5px; margin-top: 15px;">--- EXPERIMENTS ---</div>
                <div><span style="color: var(--accent); width: 100px; display: inline-block;">matrix</span>   Toggle visual effect</div>
                <div><span style="color: var(--accent); width: 100px; display: inline-block;">ai</span>       Load Artificial Intelligence</div>
                `;
        printOutput(helpHTML, true);
        break;

      case "ls":
      case "dir":
        printOutput("about   contact   work   resume   <span style='color: #ff3b30'>secrets.enc</span>", true);
        break;

      case "cd":
      case "goto":
        if (arg === ".." || arg === "home" || arg === "~") {
          navigateTo("/");
          printOutput("Navigating to /...");
        } else if (arg === "about" || arg === "contact" || arg === "resume") {
          navigateTo(`/${arg}`);
          printOutput(`Navigating to /${arg}...`);
        } else if (arg === "work") {
          navigateTo("/#work");
          printOutput("Navigating to /#work...");
        } else {
          printOutput(`bash: cd: ${arg}: No such directory`);
        }
        break;

      case "cat":
        if (arg === "secrets.enc") printOutput("ACCESS DENIED: File encrypted.");
        else if (arg === "about") printOutput("&lt;h1&gt;About&lt;/h1&gt;", true);
        else printOutput(`cat: ${arg}: Permission denied or not found.`);
        break;

      case "clear":
      case "cls":
        cmdOutput!.innerHTML = "";
        break;

      case "ai":
      case "chat":
        isAiMode = true;
        printOutput("S.A.M. v1.0 ONLINE. Talk to me.");
        break;
        
      case "matrix":
        printOutput("Initializing Matrix...");
        toggleMatrix(true);
        break;

      case "blackout":
        printOutput("INITIATING SYSTEM POWER CUT...", true);
        setTimeout(toggleBlackout, 800);
        break;

      case "gravity":
        printOutput("WARNING: ARTIFICIAL GRAVITY GENERATORS FAILING...", true);
        setTimeout(() => {
          printOutput("CRITICAL ERROR: STRUCTURE UNSTABLE.");
          initGravity();
        }, 1000);
        break;

      case "exit":
      case "gui":
        toggleTerminal();
        break;

      default:
        if (cmdText.trim() === "") break;

        fetch("/api/terminal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "message", text: cmdText }),
        }).then(async (response) => {
          if (!response.ok) throw new Error("Network offline");
          const payload = await response.json() as { id?: string };
          if (payload.id) seenMessageIds.add(payload.id);
        }).catch(() => {
          printOutput(`<span style="color:#ff3b30">Network offline. Message failed.</span>`, true);
        });

        printGlobalMessage("You", cmdText);
        break;
    }
  }

  function handleVimMode(input: string) {
    if (input.toLowerCase() === ":wq") {
      isVimMode = false;
      printOutput("Exited VIM.");
    }
  }

  function processAiQuery(input: string) {
    const text = input.toLowerCase();
    let response = "Query not found. Try asking about 'Swayam Capital project' or 'contact'.";
    let action: (() => void) | null = null;

    if (text.includes("hello")) response = "Greetings. I am S.A.M. How can I help?";
    else if (text.includes("swayam")) response = "Swayam is a Creative Developer based in Pune, India.";
    else if (text.includes("exit")) { response = "Session closed."; isAiMode = false; }
    else if (text.includes("matrix")) { response = "Entering the real world."; action = () => toggleMatrix(true); }

    const loadingId = "ai-loading-" + Date.now();
    printOutput(`<span id="${loadingId}" style="color: #0f0">S.A.M. ></span> Thinking...`, true);

    setTimeout(() => {
      const loadingElement = document.getElementById(loadingId);
      if (loadingElement && loadingElement.parentElement) loadingElement.parentElement.remove();

      const line = document.createElement("div");
      const label = document.createElement("span");
      label.style.color = "#0f0";
      label.textContent = "S.A.M. > ";
      const responseText = document.createTextNode("");
      line.append(label, responseText);
      cmdOutput!.appendChild(line);

      let i = 0;
      const typeInterval = setInterval(() => {
        responseText.data += response.charAt(i);
        cmdOutput!.scrollTop = cmdOutput!.scrollHeight;
        i++;
        if (i >= response.length) {
          clearInterval(typeInterval);
          if (action) setTimeout(action, 600);
        }
      }, 30);
    }, 800);
  }

  let tapCount = 0, tapTimer: NodeJS.Timeout;
  document.addEventListener("click", (e) => {
    const clickedLogo = (e.target as HTMLElement).closest(".logo");
    if (clickedLogo) {
      tapCount++;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => (tapCount = 0), 500);

      if (tapCount === 3) {
        e.preventDefault();
        toggleTerminal();
        tapCount = 0;
      }
    }
  });

  document.getElementById("cmd-close-mobile")?.addEventListener("click", toggleTerminal);
}

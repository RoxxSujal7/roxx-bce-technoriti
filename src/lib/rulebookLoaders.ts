// Load rulebooks via webpack JS chunks and convert to in-memory blob: URLs so
// browser download managers (e.g. IDM) do not intercept .pdf HTTP requests.
export const RULEBOOK_CHUNK_LOADERS: Record<
  string,
  () => Promise<{ default: string }>
> = {
  "/rulebooks/events/CSE_Limited_AI_Hackathon.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cse-hackathon" */ "../../public/rulebooks/events/CSE_Limited_AI_Hackathon.pdf"
    ),
  "/rulebooks/events/CSE_Code_Chaos.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cse-code-chaos" */ "../../public/rulebooks/events/CSE_Code_Chaos.pdf"
    ),
  "/rulebooks/events/CSE_Coding_Quiz_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cse-coding-quiz" */ "../../public/rulebooks/events/CSE_Coding_Quiz_Challenge.pdf"
    ),
  "/rulebooks/events/CSE_Cyber_Security_CTF.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cse-cyber-ctf" */ "../../public/rulebooks/events/CSE_Cyber_Security_CTF.pdf"
    ),
  "/rulebooks/events/EE_Open_Innovation_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ee-open-innovation" */ "../../public/rulebooks/events/EE_Open_Innovation_Challenge.pdf"
    ),
  "/rulebooks/events/EE_Maze_Solver.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ee-maze-solver" */ "../../public/rulebooks/events/EE_Maze_Solver.pdf"
    ),
  "/rulebooks/events/EE_Hurdlemania.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ee-hurdlemania" */ "../../public/rulebooks/events/EE_Hurdlemania.pdf"
    ),
  "/rulebooks/events/ECE_Line_Follower_RoboRace.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-line-follower" */ "../../public/rulebooks/events/ECE_Line_Follower_RoboRace.pdf"
    ),
  "/rulebooks/events/ECE_Circuit_Innovators_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-circuit-innovators" */ "../../public/rulebooks/events/ECE_Circuit_Innovators_Challenge.pdf"
    ),
  "/rulebooks/events/ECE_MATLAB_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-matlab" */ "../../public/rulebooks/events/ECE_MATLAB_Challenge.pdf"
    ),
  "/rulebooks/events/Mechanical_RoboSoccer.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-robosoccer" */ "../../public/rulebooks/events/Mechanical_RoboSoccer.pdf"
    ),
  "/rulebooks/events/Mechanical_Robo_Sumo.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-robosumo" */ "../../public/rulebooks/events/Mechanical_Robo_Sumo.pdf"
    ),
  "/rulebooks/events/ECE_Robo_War.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-robowar" */ "../../public/rulebooks/events/ECE_Robo_War.pdf"
    ),
  "/rulebooks/events/Civil_Bridge_It.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ce-bridge-it" */ "../../public/rulebooks/events/Civil_Bridge_It.pdf"
    ),
  "/rulebooks/events/Civil_Build_It.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ce-build-it" */ "../../public/rulebooks/events/Civil_Build_It.pdf"
    ),
  "/rulebooks/events/Civil_Seismic_Survivor.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ce-seismic-survivor" */ "../../public/rulebooks/events/Civil_Seismic_Survivor.pdf"
    ),
  "/rulebooks/events/Mechanical_RC_Thrust_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-rc-thrust" */ "../../public/rulebooks/events/Mechanical_RC_Thrust_Challenge.pdf"
    ),
  "/rulebooks/events/Mechanical_SolidWorks_Design_Challenge.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-solidworks" */ "../../public/rulebooks/events/Mechanical_SolidWorks_Design_Challenge.pdf"
    ),
  "/rulebooks/events/ECE_Quiz_Competition.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-quiz" */ "../../public/rulebooks/events/ECE_Quiz_Competition.pdf"
    ),
  "/rulebooks/events/ECE_PaintBall_and_Fun_Event.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-ece-paintball" */ "../../public/rulebooks/events/ECE_PaintBall_and_Fun_Event.pdf"
    ),
  "/rulebooks/events/Cultural_Nukkad_Natak.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cultural-nukkad" */ "../../public/rulebooks/events/Cultural_Nukkad_Natak.pdf"
    ),
  "/rulebooks/events/Cultural_Singing.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cultural-singing" */ "../../public/rulebooks/events/Cultural_Singing.pdf"
    ),
  "/rulebooks/events/Cultural_Dance.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-cultural-dance" */ "../../public/rulebooks/events/Cultural_Dance.pdf"
    ),
  "/rulebooks/events/Mechanical_E_Sports.pdf": () =>
    import(
      /* webpackChunkName: "rulebook-me-esports" */ "../../public/rulebooks/events/Mechanical_E_Sports.pdf"
    ),
  "/rulebooks/CE.pdf": () =>
    import(/* webpackChunkName: "rulebook-ce" */ "../../public/rulebooks/CE.pdf"),
  "/rulebooks/CSE.pdf": () =>
    import(/* webpackChunkName: "rulebook-cse" */ "../../public/rulebooks/CSE.pdf"),
  "/rulebooks/Cultural.pdf": () =>
    import(/* webpackChunkName: "rulebook-cultural" */ "../../public/rulebooks/Cultural.pdf"),
  "/rulebooks/ECE.pdf": () =>
    import(/* webpackChunkName: "rulebook-ece" */ "../../public/rulebooks/ECE.pdf"),
  "/rulebooks/EE.pdf": () =>
    import(/* webpackChunkName: "rulebook-ee" */ "../../public/rulebooks/EE.pdf"),
  "/rulebooks/ME.pdf": () =>
    import(/* webpackChunkName: "rulebook-me" */ "../../public/rulebooks/ME.pdf"),
};

export function hasRulebookChunk(rulebookPath: string): boolean {
  return Boolean(RULEBOOK_CHUNK_LOADERS[rulebookPath]);
}

export function dataUrlToPdfBlobUrl(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(",");
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
}

export async function loadRulebookBlobUrl(rulebookPath: string): Promise<string> {
  const chunkLoader = RULEBOOK_CHUNK_LOADERS[rulebookPath];
  if (!chunkLoader) {
    throw new Error(`No chunk loader registered for ${rulebookPath}`);
  }
  const mod = await chunkLoader();
  if (typeof mod.default === "string" && mod.default.startsWith("data:")) {
    return dataUrlToPdfBlobUrl(mod.default);
  }
  const targetUrl = typeof mod.default === "string" && mod.default ? mod.default : rulebookPath;
  const response = await fetch(targetUrl);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

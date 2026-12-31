import type { ProjectType } from "@/types/brief";

const names = { auto: "Auto", website: "Website", mobile_app: "Mobile app", web_app: "Web app",
  dashboard_data: "Dashboard/data", video_design: "Video/design", other: "Other" };
export default function ProjectSelector({ value, change, resolved, disabled }: {
  value: ProjectType; change: (v: ProjectType) => void; resolved?: ProjectType; disabled?: boolean;
}) {
  return <label className="profile">Project type
    <select value={value} disabled={disabled} onChange={e => change(e.target.value as ProjectType)}>
      {Object.entries(names).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
    {value === "auto" && <span>{resolved ? names[resolved] : "Auto picks the checklist from the request"}</span>}
  </label>;
}

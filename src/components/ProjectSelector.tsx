import type { ProjectType } from "@/types/brief";

const names = { auto: "Auto", website: "Website", mobile_app: "Mobile app", web_app: "Web app",
  dashboard_data: "Dashboard/data", video_design: "Video/design", other: "Other" };
export default function ProjectSelector({ value, change, resolved, disabled }: {
  value: ProjectType; change: (v: ProjectType) => void; resolved?: ProjectType; disabled?: boolean;
}) {
  return <fieldset className="profile" disabled={disabled}>
    <legend>Project type
      {value === "auto" && <span>{resolved ? names[resolved] : "Auto picks the checklist from the request"}</span>}
    </legend>
    <div className="segments">
      {(Object.keys(names) as ProjectType[]).map(key => (
        <label key={key}>
          <input className="sr-only" type="radio" name="projectType" value={key}
            checked={value === key} onChange={() => change(key)}/>
          {names[key]}
        </label>
      ))}
    </div>
  </fieldset>;
}

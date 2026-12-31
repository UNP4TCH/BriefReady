import type { ProjectType } from "@/types/brief";

const names = { auto: "Auto", website: "Website", mobile_app: "Mobile app", web_app: "Web app",
  dashboard_data: "Dashboard/data", video_design: "Video/design", other: "Other" };
export default function ProjectSelector({ value, change, resolved, disabled }: {
  value: ProjectType; change: (v: ProjectType) => void; resolved?: ProjectType; disabled?: boolean;
}) {
  return <fieldset className="profile" disabled={disabled}>
    <legend>Project type
      {value === "auto" && resolved && <span>{names[resolved]}</span>}
    </legend>
    <div className="segments">
      {(Object.keys(names) as ProjectType[]).map(key => (
        <label key={key}>
          <input className="sr-only" type="radio" name="projectType" value={key}
            checked={value === key} onChange={() => change(key)}/>
          {names[key]}{key === "auto" && !resolved && <small>Detect from message</small>}
        </label>
      ))}
    </div>
  </fieldset>;
}

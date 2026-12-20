import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import FeatureTierBadge from "./ui/FeatureTierBadge";

export default function ModuleLayout({ title, subtitle, tabs = [] }) {
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const visible = tabs.filter((tab) => tab.roles?.includes(profile?.role));
  const active = visible.find((tab) => tab.path === pathname) || visible.find((tab) => tab.end === false && pathname.startsWith(tab.path));
  const showGroups = new Set(visible.map((tab) => tab.group).filter(Boolean)).size > 1;
  return <div className="module-shell">
    <div className="module-heading"><div><h1>{title}</h1>{subtitle ? <p>{subtitle}</p> : null}</div></div>
    {visible.length > 1 ? <nav className="module-tabs" aria-label={`${title} navigation`}>
      {visible.map((tab, index) => {
        const startsGroup = showGroups && tab.group && tab.group !== visible[index - 1]?.group;
        return <span key={tab.path} style={{ display: "contents" }}>
          {startsGroup ? <span className="module-tab-group" style={{ alignSelf: "center", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", opacity: 0.6, marginLeft: index ? 12 : 0, marginRight: 4, whiteSpace: "nowrap" }}>{tab.group}</span> : null}
          <NavLink to={tab.path} end={tab.end ?? true} title={tab.hint || undefined} className={({ isActive }) => isActive ? "module-tab active" : "module-tab"}>
            <span>{tab.label}</span><FeatureTierBadge tier={tab.tier}/>
          </NavLink>
        </span>;
      })}
    </nav> : null}
    {active?.hint ? <p className="module-tab-hint muted-text" style={{ margin: "6px 0 10px", fontSize: 13 }}>{active.hint}</p> : null}
    <div className="module-content"><Outlet/></div>
  </div>;
}

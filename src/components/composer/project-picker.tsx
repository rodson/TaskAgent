"use client";

import { Picker, legendClass, optionClass } from "./picker";

/** 项目单选；不列出归档项目（FR-011） */
export function ProjectPicker({
  id,
  projects,
  defaultValue,
  active,
}: {
  id: string;
  projects: { id: string; name: string }[];
  defaultValue: string;
  active: boolean;
}) {
  return (
    <Picker id={id} label="选择项目" tooltip="项目" icon="folder" active={active}>
      <fieldset>
        <legend className={legendClass}>项目</legend>
        <label className={optionClass}>
          <input
            type="radio"
            name="projectId"
            value=""
            defaultChecked={!defaultValue}
            className="size-4"
          />
          无项目
        </label>
        {projects.map((project) => (
          <label key={project.id} className={optionClass}>
            <input
              type="radio"
              name="projectId"
              value={project.id}
              defaultChecked={defaultValue === project.id}
              className="size-4"
            />
            <span className="truncate">{project.name}</span>
          </label>
        ))}
        {projects.length === 0 && (
          <p className="px-3 py-2 text-meta text-muted">
            还没有项目，可在
            <a href="/manage#projects" className="underline">
              管理
            </a>
            中新建。
          </p>
        )}
      </fieldset>
    </Picker>
  );
}

import { ICON_SHAPES, Icon } from "@basis-app/ui";

export default function AllIcons() {
  return (
    <ul className="icons">
      {Object.keys(ICON_SHAPES).map((name) => (
        <li key={name}>
          <Icon name={name} /> <code>{name}</code>
        </li>
      ))}
    </ul>
  );
}

import AsyncContent from "@frontend/components/common/AsyncContent";
import { JSXElement } from "solid-js";

import { Json } from "../../components/Json";
import { api, load } from "../../lib/api";
import { useLoad } from "../../lib/query";

export function UserConfig(props: { uid: string }): JSXElement {
  const config = useLoad(
    () => ["getUserConfig", props.uid],
    async () =>
      (await load(api.getUserConfig({ params: { uid: props.uid } }))) ??
      "Has no saved config.",
  );

  return (
    <AsyncContent queries={{ config }}>
      {({ configData }) => <Json value={configData()} />}
    </AsyncContent>
  );
}

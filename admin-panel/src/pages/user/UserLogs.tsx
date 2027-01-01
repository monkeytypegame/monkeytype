import { JSXElement } from "solid-js";

import { LoadMore } from "../../components/LoadMore";
import { LogTable } from "../../components/LogTable";
import { api, load } from "../../lib/api";

export function UserLogs(props: { uid: string }): JSXElement {
  return (
    <LoadMore
      pageSizes={[100]}
      load={async (offset) =>
        load(api.getUserLogs({ params: { uid: props.uid }, query: { offset } }))
      }
    >
      {(logs) => <LogTable logs={logs()} />}
    </LoadMore>
  );
}

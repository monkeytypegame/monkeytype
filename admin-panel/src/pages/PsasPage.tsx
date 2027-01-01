import { JSXElement } from "solid-js";

import { Button } from "../components/Button";
import { Page } from "../components/Page";
import { PsaList } from "../components/PsaList";
import { openPsaDialog } from "../components/psas";

export function PsasPage(): JSXElement {
  return (
    <Page
      title="psas"
      fa={{ icon: "fa-bullhorn" }}
      actions={
        <Button
          fa={{ icon: "fa-plus" }}
          text="add"
          onClick={() => openPsaDialog()}
        />
      }
    >
      <PsaList />
    </Page>
  );
}

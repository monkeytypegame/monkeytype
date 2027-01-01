import AsyncContent from "@frontend/components/common/AsyncContent";
import { JSXElement } from "solid-js";

import { Details } from "../../components/Details";
import { getMethod, useLogin } from "../../components/LoginMethods";
import { Time } from "../../components/Time";

export function UserLogin(props: { uid: string }): JSXElement {
  const login = useLogin(() => props.uid);

  return (
    <AsyncContent queries={{ login }}>
      {({ loginData }) => {
        const provider = () => loginData().login;
        const yesNo = (value: boolean | undefined): JSXElement =>
          value === undefined ? undefined : value ? "yes" : "no";
        const time = (value: number | undefined): JSXElement =>
          value === undefined ? undefined : <Time value={value} />;
        return (
          <Details
            items={[
              ["email", loginData().email],
              [
                "email of the login",
                provider() === null ? "has no login" : provider()?.email,
              ],
              ["email verified", yesNo(provider()?.emailVerified)],
              ["disabled", yesNo(provider()?.disabled)],
              [
                "login methods",
                provider()
                  ?.methods.map(
                    (it) =>
                      `${getMethod(it.id).name} (${it.email ?? "no email"})`,
                  )
                  .join(", "),
              ],
              ["created", time(provider()?.createdAt)],
              ["last login", time(provider()?.lastLoginAt)],
            ]}
          />
        );
      }}
    </AsyncContent>
  );
}

import { Integrations } from "./Integrations";

export function Settings() {
  return (
    <>
      <h1>Settings</h1>
      <section aria-labelledby="integration-title">
        <h2 id="integration-title">Integrations</h2>
        <Integrations />
      </section>
    </>
  );
}

import { useState } from "react";
import { employersPath } from "@job-hunter/contracts";

const firstLetter = 0;

// A cached logo when one exists, otherwise the employer's initial.
export function EmployerMark({ id, name }: { id?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (id && !failed)
    return (
      <img
        className="initial"
        src={employersPath + "/" + id + "/logo"}
        alt=""
        onError={() => setFailed(true)}
      />
    );
  return (
    <span className="initial" aria-hidden="true">
      {name.charAt(firstLetter).toUpperCase()}
    </span>
  );
}

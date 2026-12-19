import { createFileRoute } from "@tanstack/react-router";
import { EmployerPage } from "../../components/employers/Employer";

export const Route = createFileRoute("/employers/$employerId")({
  component: function Employer() {
    return <EmployerPage id={Route.useParams().employerId} />;
  },
  staticData: { mainClass: "settings employer" },
});

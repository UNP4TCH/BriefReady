import NavLinks from "@/components/NavLinks";
import QuickAnswers from "@/components/QuickAnswers";
import Workbench from "@/components/Workbench";

const softwareApplication = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": "BriefReady",
  "applicationCategory": "BusinessApplication",
  "operatingSystem": "Web Browser",
  "description": "Verification first project brief review workbench that separates confirmed client requirements from unclear wording and missing decisions.",
  "offers": {
    "@type": "Offer",
    "price": "0",
    "priceCurrency": "INR"
  }
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json">{JSON.stringify(softwareApplication)}</script>
      <Workbench links={<NavLinks/>}><QuickAnswers/></Workbench>
    </>
  );
}

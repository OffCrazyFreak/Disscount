import type { Metadata, ResolvingMetadata } from "next";
import { withSharePreview } from "@/utils/seo/share-metadata";
import { localizedUrl } from "@/i18n/alternates";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import LegalPage from "@/components/custom/legal/legal-page";
import LegalSection from "@/components/custom/legal/legal-section";
import { CONTACT_EMAIL } from "@/constants/site/contact";

export async function generateMetadata(
  _props: PageProps<"/[locale]/terms-of-service">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  return withSharePreview(
    {
      // Croatian only until the rewrite, so every locale points at the one real page.
      alternates: {
        canonical: localizedUrl("/terms-of-service", DEFAULT_LOCALE),
      },
      title: "Uvjeti korištenja",
      description: "Uvjeti korištenja aplikacije PingAI.",
    },
    parent,
  );
}

export default function TermsOfServicePage() {
  return (
    <LegalPage
      title="Uvjeti korištenja"
      intro="Korištenjem aplikacije PingAI prihvaćaš ove uvjete."
      lastUpdated="27. prosinca 2026."
    >
      <LegalSection heading="Prihvaćanje uvjeta">
        <p>
          Pristupanjem aplikaciji ili njezinim korištenjem slažeš se s ovim
          uvjetima. Ako se ne slažeš, nemoj koristiti aplikaciju.
        </p>
      </LegalSection>

      <LegalSection heading="Korištenje usluge">
        <p>
          PingAI služi za usporedbu cijena i organizaciju kupnje. Slažeš se da
          aplikaciju nećeš koristiti u nezakonite svrhe ni na način koji ometa
          njezin rad.
        </p>
      </LegalSection>

      <LegalSection heading="Računi">
        <p>
          Za aktivnosti na svom računu odgovaraš ti. Račun možeš obrisati u bilo
          kojem trenutku unutar aplikacije.
        </p>
      </LegalSection>

      <LegalSection heading="Slike proizvoda">
        <p>
          Dio slika proizvoda preuzet je iz baze{" "}
          <a
            className="text-primary underline"
            href="https://world.openfoodfacts.org"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Food Facts
          </a>{" "}
          i njezinih sestrinskih baza Open Beauty Facts, Open Products Facts i
          Open Pet Food Facts te je dostupan pod licencom{" "}
          <a
            className="text-primary underline"
            href="https://creativecommons.org/licenses/by-sa/3.0/deed.hr"
            target="_blank"
            rel="noopener noreferrer"
          >
            CC BY-SA 3.0
          </a>
          . Te slike prilagođavamo (obrezujemo, smanjujemo i stavljamo na bijelu
          podlogu) i dijelimo ih pod istom licencom. Dizajn pakiranja i zaštitni
          znakovi na slikama pripadaju njihovim vlasnicima.
        </p>
        <p>
          Dio slika proizvoda preuzet je iz kataloga{" "}
          <a
            className="text-primary underline"
            href="https://icecat.biz"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Icecat
          </a>{" "}
          pod licencom{" "}
          <a
            className="text-primary underline"
            href="https://iceclog.com/open-content-license/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Content License
          </a>
          . Te slike smo prilagodili (smanjili i stavili na bijelu podlogu).
          Database Right data-sheet 2026 Icecat. All rights reserved.
        </p>
        <p>
          Kad dodaš sliku proizvoda, potvrđuješ da je slika tvoja i da na njoj
          nema ljudi ni osobnih podataka. Dodavanjem nam dopuštaš da je
          besplatno i bez vremenskog ograničenja prikazujemo u aplikaciji i
          prilagođavamo na isti način. Slike koje ne prikazuju proizvod ili krše
          ova pravila možemo ukloniti.
        </p>
        <p>
          Ako imaš prava na neku sliku ili misliš da krši pravila, javi nam na{" "}
          <a
            className="text-primary underline"
            href={`mailto:${CONTACT_EMAIL}`}
          >
            {CONTACT_EMAIL}
          </a>{" "}
          uz poveznicu na proizvod. Račun ti ne treba.
        </p>
      </LegalSection>

      <LegalSection heading="Odgovornost">
        <p>
          Aplikacija se pruža „kakva jest”. Cijene i podaci mogu se razlikovati
          od stvarnih u trgovinama te ne jamčimo njihovu potpunu točnost.
        </p>
      </LegalSection>

      <LegalSection heading="Izmjene">
        <p>
          Ove uvjete možemo povremeno ažurirati. Nastavak korištenja nakon
          izmjena znači prihvaćanje novih uvjeta.
        </p>
      </LegalSection>

      <LegalSection heading="Kontakt">
        <p>
          Za pitanja o uvjetima javi se na{" "}
          <a
            className="text-primary underline"
            href={`mailto:${CONTACT_EMAIL}`}
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}

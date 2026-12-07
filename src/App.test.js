import {render,screen} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import HostTerms from "./pages/HostTerms";
import {setLanguage} from "./i18n";

// Replace the original Create React App "Learn React" placeholder with a test
// for the actual MeetOutdoors terms rendered at /host-terms.
test("host terms disclose direct payment and the commercial commission rule",()=>{
 setLanguage("sr");
 render(<MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><HostTerms/></MemoryRouter>);
 expect(screen.getByText(/Prve tri realizovane rezervacije po domaćinu/)).toHaveTextContent("provizija od 10%");
 expect(screen.getByText(/Prve tri realizovane rezervacije po domaćinu/)).toHaveTextContent("15 dana");
 expect(screen.getByText(/Prve tri realizovane rezervacije po domaćinu/)).toHaveTextContent("Naplata usluge odvija se direktno");
});

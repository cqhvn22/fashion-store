package com.fashion.order;

import jakarta.ws.rs.WebApplicationException;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class CancellationResourceTest {
    @Test void preserveLeadingZeroesAndTrim() {
        var r = CancellationResource.validate(new CancellationResource.Recipient(" ACB ", " 00123456 ", " Lê An "));
        assertEquals("00123456",r.accountNumber());
        assertEquals("Lê An",r.holder());
        assertEquals("ACB",r.bank());
    }
    @Test void rejectMalformedRecipients() {
        for (var r : new CancellationResource.Recipient[]{
                null, new CancellationResource.Recipient("ACB","1234-567","Lê An"),
                new CancellationResource.Recipient("","123456","Lê An"),
                new CancellationResource.Recipient("ACB","123456","  "),
                new CancellationResource.Recipient("ACB","123456","1234")}) {
            assertThrows(WebApplicationException.class, () -> CancellationResource.validate(r));
        }
    }
    @Test void enforceOrderWindow() {
        CancellationResource.requireCancelable("PENDING");
        CancellationResource.requireCancelable("CONFIRMED");
        for (String s : new String[]{"PROCESSING","SHIPPING","DELIVERED","CANCELLED"})
            assertThrows(WebApplicationException.class, () -> CancellationResource.requireCancelable(s));
    }
}

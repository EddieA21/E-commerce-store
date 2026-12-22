package com.eddieahiati.ecommerce.entities;

import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

class OrderItemRelationshipTest {
    @Test
    void productCanBelongToOrderItemsAcrossMultipleOrders() throws Exception {
        var productField = OrderItem.class.getDeclaredField("product");
        assertNotNull(productField.getAnnotation(ManyToOne.class));
        assertNull(productField.getAnnotation(OneToOne.class));
        assertEquals("product_id", productField.getAnnotation(JoinColumn.class).name());

        var orderItemsField = Product.class.getDeclaredField("orderItems");
        var relationship = orderItemsField.getAnnotation(OneToMany.class);
        assertNotNull(relationship);
        assertEquals("product", relationship.mappedBy());
    }
}
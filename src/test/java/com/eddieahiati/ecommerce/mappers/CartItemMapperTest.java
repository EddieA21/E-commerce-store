package com.eddieahiati.ecommerce.mappers;

import com.eddieahiati.ecommerce.entities.CartItem;
import com.eddieahiati.ecommerce.entities.Product;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;

class CartItemMapperTest {
    @Test
    void cartResponseIncludesTheProductsImageUrl() {
        var product = new Product();
        product.setId(42L);
        product.setName("Stoneware mug");
        product.setImageUrl("https://images.example.com/stoneware-mug.jpg");
        product.setPrice(new BigDecimal("24.50"));

        var cartItem = new CartItem();
        cartItem.setProduct(product);
        cartItem.setQuantity(1);

        var productCartDto = new CartItemMapperImpl().productCartDto(cartItem);

        assertEquals(product.getImageUrl(), productCartDto.getProduct().getImageUrl());
    }
}
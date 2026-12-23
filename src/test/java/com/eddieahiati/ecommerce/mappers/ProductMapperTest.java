package com.eddieahiati.ecommerce.mappers;

import com.eddieahiati.ecommerce.dtos.ProductDto;
import com.eddieahiati.ecommerce.entities.Category;
import com.eddieahiati.ecommerce.entities.Product;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProductMapperTest {
    private final ProductMapper productMapper = new ProductMapperImpl();
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void productResponseExposesProductIdAndCategoryName() throws Exception {
        var category = new Category();
        category.setId((byte) 3);
        category.setName("Home goods");

        var product = new Product();
        product.setId(42L);
        product.setName("Stoneware mug");
        product.setImageUrl("https://images.example.com/stoneware-mug.jpg");
        product.setPrice(new BigDecimal("24.50"));
        product.setCategory(category);

        var json = objectMapper.writeValueAsString(productMapper.productDto(product));

        assertTrue(json.contains("\"id\":42"));
        assertTrue(json.contains("\"categoryName\":\"Home goods\""));
        assertTrue(json.contains("\"imageUrl\":\"https://images.example.com/stoneware-mug.jpg\""));
    }

    @Test
    void productDtoMapsImageUrlToEntity() {
        var productDto = new ProductDto();
        productDto.setImageUrl("https://images.example.com/stoneware-mug.jpg");

        assertEquals(productDto.getImageUrl(), productMapper.product(productDto).getImageUrl());
    }
}
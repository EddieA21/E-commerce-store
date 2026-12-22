package com.eddieahiati.ecommerce.events;

public record StoreActivityEvent(String type, String level, String message) {
}
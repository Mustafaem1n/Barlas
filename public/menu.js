// Barlas menü verisi.
// Bu dosyayı elle düzenleyebilir ya da admin.html'den indirdiğiniz yeni menu.js ile değiştirebilirsiniz.
window.MENU = {
  "cafe": {
    "name": "Barlas",
    "slogan": "Kahve, tatlı ve iyi sohbet.",
    "address": "Adresinizi yönetim panelinden girin",
    "phone": "",
    "instagram": "barlascafe",
    "hours": "Her gün 08:00 – 00:00"
  },
  "categories": [
    {
      "id": "sicak-icecekler",
      "name": "Sıcak İçecekler",
      "items": [
        { "id": "turk-kahvesi", "name": "Türk Kahvesi", "description": "Lokum ile servis edilir", "price": 90, "popular": true, "available": true },
        { "id": "espresso", "name": "Espresso", "description": "Tek shot, yoğun aroma", "price": 80, "popular": false, "available": true },
        { "id": "americano", "name": "Americano", "description": "Espresso ve sıcak su", "price": 100, "popular": false, "available": true },
        { "id": "latte", "name": "Latte", "description": "Espresso, buharda ısıtılmış süt", "price": 120, "popular": true, "available": true },
        { "id": "cappuccino", "name": "Cappuccino", "description": "Espresso, süt ve yoğun süt köpüğü", "price": 120, "popular": false, "available": true },
        { "id": "cay", "name": "Çay", "description": "İnce belli bardakta", "price": 30, "popular": false, "available": true },
        { "id": "sahlep", "name": "Sahlep", "description": "Tarçın ile", "price": 110, "popular": false, "available": true }
      ]
    },
    {
      "id": "soguk-icecekler",
      "name": "Soğuk İçecekler",
      "items": [
        { "id": "iced-latte", "name": "Iced Latte", "description": "Buzlu espresso ve soğuk süt", "price": 130, "popular": true, "available": true },
        { "id": "iced-americano", "name": "Iced Americano", "description": "Buzlu espresso ve su", "price": 110, "popular": false, "available": true },
        { "id": "frappe", "name": "Frappe", "description": "Karamel, vanilya veya çikolata", "price": 140, "popular": false, "available": true },
        { "id": "limonata", "name": "Ev Yapımı Limonata", "description": "Taze nane ile", "price": 90, "popular": false, "available": true },
        { "id": "milkshake", "name": "Milkshake", "description": "Çilek, muz veya çikolata", "price": 140, "popular": false, "available": true }
      ]
    },
    {
      "id": "tatlilar",
      "name": "Tatlılar",
      "items": [
        { "id": "san-sebastian", "name": "San Sebastian", "description": "Akışkan çikolata sos ile", "price": 180, "popular": true, "available": true },
        { "id": "brownie", "name": "Brownie", "description": "Dondurma ile servis edilir", "price": 140, "popular": false, "available": true },
        { "id": "tiramisu", "name": "Tiramisu", "description": "Mascarpone ve espresso", "price": 160, "popular": false, "available": true },
        { "id": "cookie", "name": "Cookie", "description": "Damla çikolatalı", "price": 70, "popular": false, "available": false }
      ]
    },
    {
      "id": "atistirmaliklar",
      "name": "Atıştırmalıklar",
      "items": [
        { "id": "kasarli-tost", "name": "Kaşarlı Tost", "description": "Patates cipsi ile", "price": 150, "popular": false, "available": true },
        { "id": "karisik-tost", "name": "Karışık Tost", "description": "Kaşar, sucuk, domates", "price": 170, "popular": true, "available": true },
        { "id": "kruvasan", "name": "Tereyağlı Kruvasan", "description": "Günlük taze", "price": 120, "popular": false, "available": true }
      ]
    }
  ]
};

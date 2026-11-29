export const DA_NANG_LOCATION_ERROR = 'Vị trí trên bản đồ phải thuộc khu vực Đà Nẵng.'

// Khung bao rộng, gồm cả các huyện ngoại thành của Đà Nẵng.
export function isWithinDaNang(latitude: number, longitude: number) {
  return latitude >= 15.80 && latitude <= 16.30 && longitude >= 107.80 && longitude <= 108.50
}

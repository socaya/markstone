declare module 'geographiclib-geodesic' {
  export interface InverseResult {
    lat1: number;
    lon1: number;
    lat2: number;
    lon2: number;
    s12: number;
    azi1: number;
    azi2: number;
  }

  export interface DirectResult {
    lat1: number;
    lon1: number;
    azi1: number;
    s12: number;
    lat2: number;
    lon2: number;
    azi2: number;
  }

  export interface PolygonComputeResult {
    number: number;
    perimeter: number;
    area: number;
  }

  export interface GeodesicPolygon {
    AddPoint(lat: number, lon: number): void;
    Compute(reverse?: boolean, sign?: boolean): PolygonComputeResult;
  }

  export interface GeodesicClass {
    Inverse(lat1: number, lon1: number, lat2: number, lon2: number): InverseResult;
    Direct(lat1: number, lon1: number, azi1: number, s12: number): DirectResult;
    Polygon(polyline?: boolean): GeodesicPolygon;
  }

  const GeographicLib: {
    Geodesic: {
      WGS84: GeodesicClass;
    };
  };

  export default GeographicLib;
}

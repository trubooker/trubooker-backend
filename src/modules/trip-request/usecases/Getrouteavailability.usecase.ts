import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Usecase } from '@broker/types';
import { TripsService } from '@modules/trip/service/trip.service';
import { TripMatchingService } from '@modules/trip-matching/service/trip-matching.service';
import { RouteAvailabilityQueryDto } from '../dtos/trip-request.dto';

type AvailabilityStatus =
  | 'trips_available'      // bookable trip on that date
  | 'driver_assigned'      // a driver claimed demand for it; trip is coming
  | 'other_dates_available'// no trip that day, but the route has upcoming trips
  | 'request_pending'      // others already asked, no driver yet
  | 'no_driver';           // nothing at all

@Injectable()
export class GetRouteAvailabilityUsecase extends Usecase {
  constructor(
    private readonly tripsService: TripsService,
    private readonly matching: TripMatchingService,
  ) {
    super();
  }

  async execute(_em: EntityManager, args: RouteAvailabilityQueryDto) {
    const { origin, destination, date } = args;
    const seats = args.seats ?? 1;
    const base = { origin, destination, seats, page: 1, limit: 1 };

    // 1. Bookable trips on the requested date (same strict district matching as search-trip)
    const onDate: any = await this.tripsService.searchTrips({ ...base, date });
    const tripsOnDate: number = onDate?.meta?.totalRecords ?? 0;

    // 2. Soonest upcoming trip on this route, any date
    const upcoming: any = await this.tripsService.searchTrips(base);
    const nextTrip = upcoming?.data?.[0] ?? null;

    // 3. Request pools for this route/date
    const demand = await this.matching.getRouteDemand(origin, destination, date);

    let status: AvailabilityStatus;
    let message: string;
    let recommendedAction: 'book_trip' | 'wait' | 'try_another_date' | 'request_trip';

    if (tripsOnDate > 0) {
      status = 'trips_available';
      recommendedAction = 'book_trip';
      message = `${tripsOnDate} trip(s) available on ${date}. You can book a seat now.`;
    } else if (demand.driverClaimed) {
      status = 'driver_assigned';
      recommendedAction = 'wait';
      message = 'A driver has picked up requests for this route. The trip will appear here soon.';
    } else if (nextTrip) {
      status = 'other_dates_available';
      recommendedAction = 'try_another_date';
      message = `No driver is available on ${date}, but the next trip on this route is ${nextTrip.departureDate}.`;
    } else if (demand.openPools > 0) {
      status = 'request_pending';
      recommendedAction = 'request_trip';
      message =
        `${demand.waitingPassengers} passenger(s) have already asked for this route on ${date}. ` +
        `Drivers have been notified. Add your request to help it get picked up.`;
    } else {
      status = 'no_driver';
      recommendedAction = 'request_trip';
      message = demand.expiredWithoutDriver
        ? `No driver was available for this route on ${date} earlier. You can request it again or try another date.`
        : `No driver is available for this route on ${date} yet. Submit a request and we'll notify drivers.`;
    }

    return {
      origin,
      destination,
      date,
      status,
      driverAvailable: tripsOnDate > 0 || demand.driverClaimed,
      recommendedAction,
      message,
      tripsOnDate,
      nextTrip: nextTrip && {
        id: nextTrip.id,
        departureDate: nextTrip.departureDate,
        departureTime: nextTrip.departureTime,
        availableSeats: nextTrip.availableSeats,
        price: nextTrip.price,
      },
      demand: {
        waitingPassengers: demand.waitingPassengers,
        driverClaimed: demand.driverClaimed,
      },
    };
  }
}
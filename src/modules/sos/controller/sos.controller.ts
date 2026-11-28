import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminOnly, Roles } from '@shared/decorators/roles.decorator';
import { AuthUser } from '@shared/decorators/authUser.decorator';
import { RequirePermissions } from '@shared/decorators/permissions.decorator';
import { Permission } from 'src/types/enums/permission.enums';
import { UserRole } from '../../../types/enums';
import { SosService } from '../service/sos.service';
import { ResolveSosDto, SosListQueryDto, TriggerSosDto } from '../dtos/sos.dto';

/** Passengers and drivers can raise an SOS. */
const SosUser = () => Roles(UserRole.PASSENGER, UserRole.DRIVER);

@ApiTags('SOS')
@ApiBearerAuth()
@Controller('v1/sos')
export class SosController {
  constructor(private readonly service: SosService) {}

  @SosUser()
  @Post()
  @ApiOperation({ summary: 'SOS button pressed: store location + who pressed it, alert admins' })
  trigger(@AuthUser() user: any, @Body() dto: TriggerSosDto) {
    return this.service.trigger(user.sub, dto);
  }

  @SosUser()
  @Get('mine')
  @ApiOperation({ summary: 'My recent SOS alerts and their status' })
  mine(@AuthUser() user: any) {
    return this.service.listMine(user.sub);
  }

  @SosUser()
  @Patch(':id/cancel')
  @ApiOperation({ summary: "Cancel my open SOS (false alarm / I'm safe)" })
  cancel(@AuthUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(user.sub, id);
  }
}

@ApiTags('Admin - SOS')
@ApiBearerAuth()
@Controller('v1/admin/sos')
export class AdminSosController {
  constructor(private readonly service: SosService) {}

  // NOTE: reuses an existing permission so current admin roles keep working.
  // Swap in dedicated SOS_VIEW / SOS_MANAGE permissions once they're granted.
  @AdminOnly() @RequirePermissions(Permission.USER_VIEW)
  @Get()
  @ApiOperation({ summary: 'List SOS alerts (active first, newest first)' })
  list(@Query() q: SosListQueryDto) {
    return this.service.adminList(q);
  }

  @AdminOnly() @RequirePermissions(Permission.USER_VIEW)
  @Get(':id')
  @ApiOperation({ summary: 'One SOS alert with map link' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.adminGet(id);
  }

  @AdminOnly() @RequirePermissions(Permission.USER_VIEW)
  @Patch(':id/acknowledge')
  @ApiOperation({ summary: 'Mark an SOS as seen / being handled' })
  acknowledge(@Param('id', ParseUUIDPipe) id: string, @AuthUser() user: any) {
    return this.service.acknowledge(id, user.email);
  }

  @AdminOnly() @RequirePermissions(Permission.USER_VIEW)
  @Patch(':id/resolve')
  @ApiOperation({ summary: 'Close an SOS with an optional outcome note' })
  resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveSosDto,
    @AuthUser() user: any,
  ) {
    return this.service.resolve(id, dto.note, user.email);
  }
}